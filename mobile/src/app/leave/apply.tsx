import { useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router } from 'expo-router';
import { CalendarDays, Paperclip, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { MonthCalendar } from '@/components/app/MonthCalendar';
import { StackHeader } from '@/components/app/StackHeader';
import { BottomSheet, Button, Chip, ErrorText, FieldLabel, Input, Screen, SelectField, Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useFormError } from '@/hooks/use-form-error';
import { applyLeave, getLeaveRequests } from '@/lib/api/endpoints';
import { errorMessage, toApiError } from '@/lib/api/errors';
import { keys, useHolidays, useLeaveBalances, useLeaveTypes, useMe } from '@/lib/api/queries';
import { type Attachment, MAX_ATTACHMENT_BYTES, prepareAttachment } from '@/lib/files/attachment';
import { addDays, fmtDate, fmtLongDate, fmtWeekday, fromYmd, todayYmd } from '@/lib/format';

/** How far ahead leave can be asked for. */
const MAX_AHEAD_DAYS = 365;

type Half = 'FULL' | 'FIRST_HALF' | 'SECOND_HALF';

/** Working days in a range, leaving out week offs and holidays, as the server counts them. */
function countDays(from: string, to: string, isOff: (d: string) => boolean) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (!isOff(d)) n++;
  return n;
}

/** Phase 2: Apply leave. Type, from, to, half day (first/second half), reason, attachment. */
export default function ApplyLeaveScreen() {
  const qc = useQueryClient();
  const typesQ = useLeaveTypes();
  const weekOffs = useMe().data?.shift?.week_off_days ?? [];
  const today = todayYmd();
  const maxDate = addDays(today, MAX_AHEAD_DAYS);
  const holidayList = useHolidays(today, maxDate).data;
  const holidays = new Map((holidayList ?? []).map((h) => [h.date, h.name]));
  const isOff = (d: string) => holidays.has(d) || weekOffs.includes(fromYmd(d).getDay());
  const types = typesQ.data ?? [];
  const [typeId, setTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [half, setHalf] = useState<Half>('FULL');
  const [reason, setReason] = useState('');
  const [file, setFile] = useState<Attachment | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [picking, setPicking] = useState(false);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [error, setError] = useFormError([typeId, from, to, half, reason, file?.uri]);
  const [busy, setBusy] = useState(false);
  /** An earlier try got no answer: the server may have saved it all the same. */
  const unanswered = useRef(false);

  const type = types.find((t) => t.id === typeId) ?? types[0];
  // Every year has its own balance: January leave asked for in December uses the new one.
  const year = Number((from ?? today).slice(0, 4));
  const balances = useLeaveBalances(year).data ?? [];
  const oneYear = !to || Number(to.slice(0, 4)) === year;
  const balance = balances.find((b) => b.leave_type.id === type?.id);
  const single = !!from && (!to || to === from);
  const isHalf = single && half !== 'FULL' && !!type?.allow_half_day;
  const days = from ? (isHalf ? 0.5 : countDays(from, to ?? from, isOff)) : 0;
  const needsFile = !!type && type.requires_attachment_after_days !== null && days > type.requires_attachment_after_days;

  function pick(d: string) {
    if (!from || (from && to) || d < from) {
      setFrom(d);
      setTo(null);
    } else setTo(d);
  }

  async function attach() {
    const res = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
    if (res.canceled) return;
    setError(null);
    setPreparing(true);
    try {
      const ready = await prepareAttachment(res.assets[0]);
      if (ready.size > MAX_ATTACHMENT_BYTES) return setError('The file is larger than 4 MB. Pick a smaller photo or PDF.');
      setFile(ready);
    } catch {
      setError('This photo could not be read. Pick another photo or a PDF.');
    } finally {
      setPreparing(false);
    }
  }

  function finish() {
    void qc.invalidateQueries({ queryKey: keys.leaveRequests });
    void qc.invalidateQueries({ queryKey: ['leave-balances'] });
    router.back();
  }

  async function submit() {
    if (!type) return setError('Pick a leave type.');
    if (!from) return setError('Pick the dates of your leave.');
    if (days === 0) return setError('These dates are all week offs or holidays. Pick working days.');
    // Leave over New Year uses two balances: the server checks those on approval.
    if (balance && oneYear && type.yearly_quota > 0 && days > balance.balance) return setError(`You have ${balance.balance} ${type.name.toLowerCase()} days left in ${year}.`);
    if (!reason.trim()) return setError('Add a short reason.');
    if (needsFile && !file) return setError(`Attach a document for ${type.name.toLowerCase()} longer than ${type.requires_attachment_after_days} days.`);
    setError(null);
    setBusy(true);
    const request = {
      leave_type_id: type.id,
      from_date: from,
      to_date: isHalf ? from : (to ?? from),
      is_half_day: isHalf,
      half_day_part: isHalf ? (half as 'FIRST_HALF' | 'SECOND_HALF') : undefined,
      reason: reason.trim(),
    };
    try {
      await applyLeave({ ...request, attachment: file });
      finish();
    } catch (e) {
      const err = toApiError(e);
      if (err.code === 'NETWORK_ERROR') unanswered.current = true;
      // The answer got lost, or the second try is refused because of the first: look whether the request is there.
      if (unanswered.current && (err.code === 'NETWORK_ERROR' || err.code === 'CONFLICT')) {
        const saved = (await getLeaveRequests().catch(() => [])).some(
          (r) => r.status === 'PENDING' && r.leave_type.id === request.leave_type_id && r.from_date === request.from_date && r.to_date === request.to_date && r.reason === request.reason,
        );
        if (saved) return finish();
      }
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Screen header={<StackHeader title="Apply leave" close modal />} bottomInset>
      <FieldLabel>Leave type</FieldLabel>
      {typesQ.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ alignSelf: 'flex-start' }} />
      ) : types.length === 0 ? (
        <Txt size={13} color={colors.muted}>
          No leave types are set up yet. Ask HR.
        </Txt>
      ) : (
        <View style={styles.wrap}>
          {types.map((t) => (
            <Chip key={t.id} label={t.name} selected={t.id === type?.id} onPress={() => setTypeId(t.id)} />
          ))}
        </View>
      )}
      {balance && type && type.yearly_quota > 0 && (
        <Txt size={12.5} color={colors.muted} style={{ marginTop: 8 }}>
          {balance.balance} of {balance.opening + balance.credited + balance.adjusted} days left in {year}
        </Txt>
      )}

      <FieldLabel hint="Tap the first and last day">Dates</FieldLabel>
      <SelectField
        icon={<CalendarDays size={18} color={colors.subtle} />}
        value={from ? (single ? fmtLongDate(from) : `${fmtWeekday(from)} ${fmtDate(from)} → ${fmtWeekday(to!)} ${fmtDate(to!)}`) : null}
        placeholder="Pick dates"
        onPress={() => setPicking(true)}
      />

      {single && type?.allow_half_day && (
        <>
          <FieldLabel>Duration</FieldLabel>
          <View style={styles.wrap}>
            <Chip label="Full day" selected={half === 'FULL'} onPress={() => setHalf('FULL')} />
            <Chip label="First half" selected={half === 'FIRST_HALF'} onPress={() => setHalf('FIRST_HALF')} />
            <Chip label="Second half" selected={half === 'SECOND_HALF'} onPress={() => setHalf('SECOND_HALF')} />
          </View>
        </>
      )}

      {from && (
        <View style={styles.total}>
          <Txt size={13.5} color={colors.primary}>
            Working days
          </Txt>
          <Txt size={15} weight="semibold" color={colors.primary}>
            {days} day{days === 1 ? '' : 's'}
          </Txt>
        </View>
      )}

      <FieldLabel>Reason</FieldLabel>
      <Input value={reason} onChangeText={setReason} placeholder="For example: family function" multiline maxLength={2000} />

      <FieldLabel hint={needsFile ? 'Required' : 'Optional · photo or PDF'}>Attachment</FieldLabel>
      {file ? (
        <View style={styles.file}>
          <Paperclip size={17} color={colors.primary} />
          <Txt size={13.5} weight="medium" numberOfLines={1} style={{ flex: 1 }}>
            {file.name}
          </Txt>
          <Pressable onPress={() => setFile(null)} hitSlop={8} accessibilityLabel="Remove attachment">
            <X size={18} color={colors.muted} />
          </Pressable>
        </View>
      ) : (
        <Button title="Attach a photo or PDF" variant="secondary" icon={<Paperclip size={17} color={colors.ink} />} onPress={() => void attach()} loading={preparing} />
      )}

      <ErrorText>{error}</ErrorText>
      <Button title="Submit request" size="lg" onPress={() => void submit()} loading={busy} disabled={!types.length || preparing} style={{ marginTop: 24 }} />

      <BottomSheet
        open={picking}
        onClose={() => setPicking(false)}
        title="Pick dates"
        footer={<Button title={from ? 'Done' : 'Pick a date'} size="lg" disabled={!from} onPress={() => setPicking(false)} />}
      >
        <MonthCalendar
          month={month}
          onMonthChange={setMonth}
          months={2}
          startDate={today}
          minMonth={today.slice(0, 7)}
          maxMonth={maxDate.slice(0, 7)}
          today={today}
          selected={{ from, to }}
          isDisabled={(d) => d > maxDate}
          mutedOf={isOff}
          onPress={pick}
        />
        <Txt size={12} color={colors.muted} style={{ marginTop: 8 }}>
          Grey days are week offs and holidays. They aren&apos;t counted as leave.
        </Txt>
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  total: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 11, marginTop: 14 },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, paddingHorizontal: 14, height: 50, backgroundColor: colors.surface },
});
