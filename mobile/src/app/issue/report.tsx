import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { ChevronRight, CircleCheck } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from 'react-native';

import { StackHeader } from '@/components/app/StackHeader';
import { Badge, Button, Card, Chip, ErrorText, FieldLabel, Input, Screen, Txt } from '@/components/ui';
import { colors, radius } from '@/constants/theme';
import { useFormError } from '@/hooks/use-form-error';
import { createIssue } from '@/lib/api/endpoints';
import { errorMessage } from '@/lib/api/errors';
import { keys, useMyIssues } from '@/lib/api/queries';
import { fmtAgo } from '@/lib/format';
import { ISSUE_CATEGORIES, ISSUE_CATEGORY_LABEL, ISSUE_STATUS } from '@/lib/issues/labels';
import type { IssueCategory, IssueReport } from '@/types/api';

const openTicket = (id: string) => router.push({ pathname: '/issue/[id]', params: { id } });

/**
 * Report an issue: what it is about and what happened. The phone model, OS and app version go with it. It becomes a
 * ticket: the employee's admin sees it under Issue Tickets in the portal, and both can write on it (issue/[id]).
 */
export default function ReportIssueScreen() {
  const qc = useQueryClient();
  const mine = useMyIssues();
  const [category, setCategory] = useState<IssueCategory | null>(null);
  const [description, setDescription] = useState('');
  const [error, setError] = useFormError([category, description]);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<IssueReport | null>(null);

  async function submit() {
    if (!category) return setError('Pick what the issue is about.');
    if (description.trim().length < 5) return setError('Describe what happened.');
    setError(null);
    setBusy(true);
    try {
      const ticket = await createIssue({
        category,
        description: description.trim(),
        platform: Platform.OS === 'ios' ? 'IOS' : 'ANDROID',
        device_model: [Device.manufacturer, Device.modelName].filter(Boolean).join(' ').slice(0, 120) || undefined,
        os_version: Device.osVersion?.slice(0, 40) ?? undefined,
        app_version: Constants.expoConfig?.version,
      });
      void qc.invalidateQueries({ queryKey: keys.issues });
      setSent(ticket);
      setCategory(null);
      setDescription('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <Screen header={<StackHeader title="Report an issue" />} bottomInset>
        {sent ? (
          <Pressable style={styles.sent} onPress={() => openTicket(sent.id)} accessibilityRole="button">
            <CircleCheck size={22} color={colors.successInk} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt size={14} weight="semibold" color={colors.successInk}>
                Ticket #{sent.ticket_no} sent to your admin
              </Txt>
              <Txt size={12.5} color={colors.ink}>
                You will get a notification when they answer. Tap to open it and add more.
              </Txt>
            </View>
            <ChevronRight size={18} color={colors.successInk} />
          </Pressable>
        ) : (
          <View style={styles.explain}>
            <Txt size={13} color={colors.ink}>
              Something not working? Tell your admin here. Your phone model and app version are sent with it.
            </Txt>
          </View>
        )}

        <FieldLabel>What is it about?</FieldLabel>
        <View style={styles.wrap}>
          {ISSUE_CATEGORIES.map((c) => (
            <Chip
              key={c.value}
              label={c.label}
              selected={category === c.value}
              onPress={() => {
                setCategory(c.value);
                setSent(null);
              }}
            />
          ))}
        </View>

        <FieldLabel hint={`${description.length}/2000`}>What happened?</FieldLabel>
        <Input
          value={description}
          onChangeText={(t) => {
            setDescription(t);
            setSent(null);
          }}
          placeholder="For example: check-out shows an error after the selfie"
          multiline
          maxLength={2000}
          style={{ minHeight: 120, textAlignVertical: 'top' }}
        />

        <ErrorText>{error}</ErrorText>
        <Button title="Send" size="lg" onPress={() => void submit()} loading={busy} style={{ marginTop: 20 }} />

        <Txt size={15} weight="semibold" style={{ marginTop: 28, marginBottom: 10 }}>
          Your tickets
        </Txt>
        {mine.isPending ? (
          <ActivityIndicator color={colors.primary} />
        ) : !mine.data?.length ? (
          <Txt size={13} color={colors.muted}>
            You haven&apos;t reported anything yet.
          </Txt>
        ) : (
          mine.data.map((r) => (
            <Pressable key={r.id} onPress={() => openTicket(r.id)} accessibilityRole="button" style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Card style={{ padding: 14, marginBottom: 10, gap: 6 }}>
                <View style={styles.head}>
                  <Txt size={13.5} weight="semibold" style={{ flex: 1 }} numberOfLines={1}>
                    #{r.ticket_no} · {ISSUE_CATEGORY_LABEL[r.category]}
                  </Txt>
                  <Badge label={ISSUE_STATUS[r.status].label} tone={ISSUE_STATUS[r.status].tone} dot />
                  <ChevronRight size={16} color={colors.subtle} />
                </View>
                <Txt size={13} color={colors.ink} numberOfLines={2}>
                  {r.description}
                </Txt>
                {r.last_message && (
                  <View style={styles.reply}>
                    <Txt size={12} weight="semibold" color={colors.muted}>
                      {r.last_message.from_employee ? 'You' : (r.last_message.author?.full_name ?? 'Your admin')} · {fmtAgo(r.last_message.created_at)}
                    </Txt>
                    <Txt size={13} color={colors.ink} numberOfLines={2}>
                      {r.last_message.body}
                    </Txt>
                  </View>
                )}
                <Txt size={11.5} color={colors.subtle}>
                  Opened {fmtAgo(r.created_at)}
                </Txt>
              </Card>
            </Pressable>
          ))
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  explain: { backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 14 },
  sent: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.successSoft, borderRadius: radius.lg, padding: 14 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reply: { backgroundColor: colors.porcelain, borderRadius: radius.md, padding: 10, gap: 2 },
});
