// The public booking page (9c): no session. The type, its free times for a range of dates in the
// guest's zone, and booking one.
import { type UseMutationResult, type UseQueryResult, useMutation, useQuery } from '@tanstack/react-query';
import { ApiError, homaClient, unwrap } from '@/api';
import {
  type BookInput,
  type BookingSlots,
  BookingSlotsSchema,
  type BookResult,
  BookResultSchema,
  type PublicBookingType,
  PublicBookingTypeSchema,
} from '@/schemas';

type Address = { username: string; slug: string };
// A missing page stays missing: show it at once instead of retrying.
const retry = (n: number, err: Error): boolean => !(err instanceof ApiError && err.status === 404) && n < 3;

export const usePublicBookingType = ({ username, slug }: Address): UseQueryResult<PublicBookingType> =>
  useQuery({
    queryKey: ['public-booking', username, slug],
    retry,
    queryFn: async (): Promise<PublicBookingType> =>
      PublicBookingTypeSchema.parse(
        await unwrap(homaClient.GET('/public/booking/{username}/{slug}', { params: { path: { username, slug } } })),
      ),
  });

/** Free times from `from` to `to` (dates in `tz`), grouped by date there. */
export const usePublicSlots = (
  { username, slug }: Address,
  range: { from: string; to: string; tz: string },
): UseQueryResult<BookingSlots> =>
  useQuery({
    queryKey: ['public-booking', username, slug, 'slots', range.from, range.to, range.tz],
    retry,
    queryFn: async (): Promise<BookingSlots> =>
      BookingSlotsSchema.parse(
        await unwrap(
          homaClient.GET('/public/booking/{username}/{slug}/slots', {
            params: { path: { username, slug }, query: range },
          }),
        ),
      ),
  });

export const useBook = ({ username, slug }: Address): UseMutationResult<BookResult, Error, BookInput> =>
  useMutation({
    mutationFn: async (body: BookInput): Promise<BookResult> =>
      BookResultSchema.parse(
        await unwrap(
          homaClient.POST('/public/booking/{username}/{slug}/book', { params: { path: { username, slug } }, body }),
        ),
      ),
  });
