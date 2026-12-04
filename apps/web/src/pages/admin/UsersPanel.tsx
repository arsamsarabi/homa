import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
  TextInput,
  VisuallyHidden,
} from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ChangeEvent, type FormEvent, type JSX, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { authClient } from '@/api';
import { QueryErrorAlert } from '@/components';
import { useSession } from '@/hooks/session';
import { isolate } from '@/lib/i18n';
import { notifySuccess } from '@/lib/notify';

type Row = { id: string; name: string; email: string; role?: string | null; createdAt: Date | string };

const usersKey = ['admin', 'users'] as const;
// shortcut: one page of 500; add paging when an instance has more people than that.
const LIMIT = 500;

async function listUsers(): Promise<Row[]> {
  const res = await authClient.admin.listUsers({ query: { limit: LIMIT, sortBy: 'createdAt' } });
  if (res.error) throw new Error(res.error.message ?? res.error.statusText);
  return res.data.users as Row[];
}

/** Admin → Users: everyone with an account here, and deleting one (never your own; that's in Settings). */
export function UsersPanel(): JSX.Element {
  const { t } = useTranslation();
  const me = useSession().data?.user.id;
  const queryClient = useQueryClient();
  const users = useQuery({ queryKey: usersKey, queryFn: listUsers });
  const [target, setTarget] = useState<Row>();
  const [typed, setTyped] = useState('');
  const remove = useMutation({
    mutationFn: async (row: Row): Promise<void> => {
      const res = await authClient.admin.removeUser({ userId: row.id });
      if (res.error) throw new Error(res.error.message ?? res.error.statusText);
    },
    onSuccess: async (_: unknown, row: Row): Promise<void> => {
      notifySuccess(t('adminUsers.deleted', { email: isolate(row.email) }));
      close();
      await queryClient.invalidateQueries({ queryKey: usersKey });
    },
  });
  const close = (): void => {
    setTarget(undefined);
    setTyped('');
    remove.reset();
  };

  if (users.isPending) return <Loader aria-label={t('common.loading')} />;
  if (users.isError)
    return (
      <QueryErrorAlert
        title={t('adminUsers.loadFailed')}
        error={users.error}
        onRetry={(): void => void users.refetch()}
      />
    );

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        {t('adminUsers.hint')}
      </Text>
      <Table.ScrollContainer minWidth={520}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{t('adminUsers.name')}</Table.Th>
              <Table.Th>{t('adminUsers.email')}</Table.Th>
              <Table.Th>{t('adminUsers.joined')}</Table.Th>
              <Table.Th>
                <VisuallyHidden>{t('adminUsers.actions')}</VisuallyHidden>
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {users.data.map((u) => (
              <Table.Tr key={u.id}>
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <Text size="sm">{isolate(u.name)}</Text>
                    {u.role === 'admin' && (
                      <Badge size="xs" variant="light">
                        {t('adminUsers.admin')}
                      </Badge>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{isolate(u.email)}</Text>
                </Table.Td>
                <Table.Td>
                  <Text size="sm">{new Date(u.createdAt).toLocaleDateString()}</Text>
                </Table.Td>
                <Table.Td>
                  {u.id !== me && (
                    <Button
                      size="xs"
                      variant="subtle"
                      color="red"
                      onClick={(): void => setTarget(u)}
                      aria-label={t('adminUsers.deleteLabel', { email: u.email })}
                    >
                      {t('adminUsers.delete')}
                    </Button>
                  )}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Modal opened={target !== undefined} onClose={close} title={t('adminUsers.confirmTitle')}>
        {target && (
          <form
            onSubmit={(e: FormEvent): void => {
              e.preventDefault();
              remove.mutate(target);
            }}
          >
            <Stack>
              <Text size="sm">{t('adminUsers.confirmBody', { email: isolate(target.email) })}</Text>
              <TextInput
                label={t('adminUsers.typeEmail')}
                value={typed}
                onChange={(e: ChangeEvent<HTMLInputElement>): void => setTyped(e.currentTarget.value)}
                autoComplete="off"
                data-autofocus
              />
              {remove.error && (
                <Alert color="red" role="alert">
                  {remove.error.message}
                </Alert>
              )}
              <Group justify="flex-end">
                <Button variant="default" onClick={close}>
                  {t('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  color="red"
                  loading={remove.isPending}
                  disabled={typed.trim().toLowerCase() !== target.email.toLowerCase()}
                >
                  {t('adminUsers.confirm')}
                </Button>
              </Group>
            </Stack>
          </form>
        )}
      </Modal>
    </Stack>
  );
}
