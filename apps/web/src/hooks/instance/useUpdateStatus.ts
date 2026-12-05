// The running version and whether a newer Homa release is out, for the Admin page's footer.
import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import { type UpdateStatus, UpdateStatusSchema } from '@/schemas';

/** The server asks GitHub at most every 6 hours, so an hour here is plenty. */
export const useUpdateStatus = (): UseQueryResult<UpdateStatus> =>
  useQuery({
    queryKey: ['admin', 'update'],
    queryFn: async (): Promise<UpdateStatus> => UpdateStatusSchema.parse(await unwrap(homaClient.GET('/admin/update'))),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
