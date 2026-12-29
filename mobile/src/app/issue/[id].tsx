import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { StackHeader } from '@/components/app/StackHeader';
import { Badge, Button, ErrorText, Input, Txt } from '@/components/ui';
import { MAX_CONTENT_WIDTH, colors, radius } from '@/constants/theme';
import { useFormError } from '@/hooks/use-form-error';
import { sendIssueMessage } from '@/lib/api/endpoints';
import { errorMessage } from '@/lib/api/errors';
import { keys, useIssueTicket } from '@/lib/api/queries';
import { fmtDate, fmtTime, toYmd } from '@/lib/format';
import { ISSUE_CATEGORY_LABEL, ISSUE_STATUS } from '@/lib/issues/labels';
import type { IssueMessage, IssueStatus } from '@/types/api';

const EVENT: Record<IssueStatus, string> = { OPEN: 'reopened the ticket', IN_PROGRESS: 'started working on it', RESOLVED: 'marked it resolved' };
const when = (iso: string) => `${fmtDate(toYmd(new Date(iso)))}, ${fmtTime(iso)}`;

/** One ticket: what was reported, everything written on it since, and a box to write more, also after it was resolved. */
export default function TicketScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const q = useIssueTicket(id);
  const t = q.data;
  const [text, setText] = useState('');
  const [error, setError] = useFormError([text]);
  const [busy, setBusy] = useState<null | 'send' | 'reopen'>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const resolved = t?.status === 'RESOLVED';

  async function send(reopen: boolean) {
    const message = text.trim();
    if (!message) return setError(reopen ? 'Write what is still wrong, then reopen the ticket.' : 'Write a message first.');
    setError(null);
    setBusy(reopen ? 'reopen' : 'send');
    try {
      qc.setQueryData(keys.issue(id), await sendIssueMessage(id, message, reopen));
      void qc.invalidateQueries({ queryKey: keys.issues, exact: true });
      setText('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.page}>
      <StackHeader title={t ? `Ticket #${t.ticket_no}` : 'Ticket'} action={t && <View style={{ paddingRight: 8 }}><Badge label={ISSUE_STATUS[t.status].label} tone={ISSUE_STATUS[t.status].tone} dot /></View>} />
      {!t ? (
        <View style={{ padding: 40, alignItems: 'center', gap: 12 }}>
          {q.isError ? (
            <>
              <Txt size={13.5} color={colors.muted} style={{ textAlign: 'center' }}>
                {errorMessage(q.error)}
              </Txt>
              <Button title="Try again" variant="secondary" onPress={() => void q.refetch()} />
            </>
          ) : (
            <ActivityIndicator color={colors.primary} />
          )}
        </View>
      ) : (
        <>
          <ScrollView
            ref={scroll}
            style={{ flex: 1 }}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            // the newest message is at the bottom: show it when the ticket opens and whenever one arrives
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
          >
            <Txt size={12.5} color={colors.muted} style={{ textAlign: 'center' }}>
              {ISSUE_CATEGORY_LABEL[t.category]} · opened {when(t.created_at)}
            </Txt>
            <Bubble mine text={t.description} at={t.created_at} />
            {t.messages.map((m) => (
              <Line key={m.id} m={m} />
            ))}
            {t.messages.length === 0 && (
              <Txt size={12.5} color={colors.muted} style={{ textAlign: 'center' }}>
                Sent to your admin. You will get a notification when they answer.
              </Txt>
            )}
          </ScrollView>
          <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={styles.column}>
              {resolved && (
                <Txt size={12.5} color={colors.muted} style={{ marginBottom: 8 }}>
                  This ticket is resolved. You can still write here. If the problem is back, say what is wrong and reopen it.
                </Txt>
              )}
              <Input value={text} onChangeText={setText} placeholder="Write a message" multiline maxLength={1000} style={{ height: 72 }} accessibilityLabel="Message" />
              <ErrorText>{error}</ErrorText>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                {resolved && <Button title="Reopen" variant="secondary" onPress={() => void send(true)} loading={busy === 'reopen'} disabled={!!busy} style={{ flex: 1 }} />}
                <Button title="Send" onPress={() => void send(false)} loading={busy === 'send'} disabled={!!busy} style={{ flex: 1 }} />
              </View>
            </View>
          </View>
        </>
      )}
    </KeyboardAvoidingView>
  );
}

/** A change of status, a message, or both. */
function Line({ m }: { m: IssueMessage }) {
  const name = m.from_employee ? 'You' : (m.author?.full_name ?? 'Your admin');
  return (
    <>
      {m.status && (
        <Txt size={12.5} color={colors.muted} style={{ textAlign: 'center' }}>
          {name} {EVENT[m.status]}
          {m.body ? '' : ` · ${when(m.created_at)}`}
        </Txt>
      )}
      {m.body && <Bubble mine={m.from_employee} name={name} text={m.body} at={m.created_at} />}
    </>
  );
}

function Bubble({ mine, name, text, at }: { mine: boolean; name?: string; text: string; at: string }) {
  return (
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs]}>
      {!mine && (
        <Txt size={12} weight="semibold" color={colors.primary}>
          {name}
        </Txt>
      )}
      <Txt size={14} color={mine ? '#fff' : colors.ink} selectable>
        {text}
      </Txt>
      <Txt size={11} color={mine ? 'rgba(255,255,255,0.8)' : colors.subtle} style={{ alignSelf: 'flex-end' }}>
        {when(at)}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.porcelain },
  list: { flexGrow: 1, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', padding: 16, gap: 12 },
  bubble: { maxWidth: '86%', borderRadius: radius.lg, paddingHorizontal: 14, paddingVertical: 10, gap: 3 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.primary, borderBottomRightRadius: 4 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.surface, borderBottomLeftRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  composer: { backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingHorizontal: 16, paddingTop: 12, alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH - 32 },
});
