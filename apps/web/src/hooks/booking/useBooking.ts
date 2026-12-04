// The owner's booking types and upcoming bookings (9c), with their changes.
import {
  type UseMutationResult,
  type UseQueryResult,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { homaClient, unwrap } from '@/api';
import {
  type Booking,
  BookingListSchema,
  BookingSchema,
  type BookingType,
  type BookingTypeInput,
  BookingTypeListSchema,
  BookingTypeSchema,
} from '@/schemas';

export const bookingKeys = { types: ['booking-types'] as const, bookings: ['bookings'] as const };

export const useBookingTypes = (): UseQueryResult<BookingType[]> =>
  useQuery({
    queryKey: bookingKeys.types,
    queryFn: async (): Promise<BookingType[]> =>
      BookingTypeListSchema.parse(await unwrap(homaClient.GET('/booking-types'))),
  });

export const useBookings = (): UseQueryResult<Booking[]> =>
  useQuery({
    queryKey: bookingKeys.bookings,
    queryFn: async (): Promise<Booking[]> => BookingListSchema.parse(await unwrap(homaClient.GET('/bookings'))),
  });

export type BookingTypeMutations = {
  create: UseMutationResult<BookingType, Error, BookingTypeInput>;
  update: UseMutationResult<BookingType, Error, { id: string; patch: Partial<BookingTypeInput> }>;
  remove: UseMutationResult<void, Error, string>;
};

export function useBookingTypeMutations(): BookingTypeMutations {
  const qc = useQueryClient();
  const refresh = (): Promise<void> => qc.invalidateQueries({ queryKey: bookingKeys.types });
  return {
    create: useMutation({
      mutationFn: async (body: BookingTypeInput): Promise<BookingType> =>
        BookingTypeSchema.parse(await unwrap(homaClient.POST('/booking-types', { body }))),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: async ({ id, patch }: { id: string; patch: Partial<BookingTypeInput> }): Promise<BookingType> =>
        BookingTypeSchema.parse(
          await unwrap(homaClient.PATCH('/booking-types/{id}', { params: { path: { id } }, body: patch })),
        ),
      onSettled: refresh,
    }),
    remove: useMutation({
      mutationFn: async (id: string): Promise<void> => {
        await unwrap(homaClient.DELETE('/booking-types/{id}', { params: { path: { id } } }));
      },
      onSettled: (): Promise<void> =>
        Promise.all([refresh(), qc.invalidateQueries({ queryKey: bookingKeys.bookings })]).then(() => undefined),
    }),
  };
}

export type BookingAction = 'approve' | 'decline' | 'cancel';

/** Approve, decline or cancel a booking; the calendar's events and holds change with it. */
export function useBookingAction(): UseMutationResult<Booking, Error, { id: string; action: BookingAction }> {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: BookingAction }): Promise<Booking> => {
      const opts = { params: { path: { id } } };
      const res =
        action === 'approve'
          ? homaClient.POST('/bookings/{id}/approve', opts)
          : action === 'decline'
            ? homaClient.POST('/bookings/{id}/decline', opts)
            : homaClient.POST('/bookings/{id}/cancel', opts);
      return BookingSchema.parse(await unwrap(res));
    },
    onSettled: (): void => {
      void qc.invalidateQueries({ queryKey: bookingKeys.bookings });
      void qc.invalidateQueries({ queryKey: ['occurrences'] });
      void qc.invalidateQueries({ queryKey: ['holds'] });
    },
  });
}
