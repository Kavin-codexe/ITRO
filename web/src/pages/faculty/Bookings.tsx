import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CalendarCheck } from "lucide-react";
import { asList, fetchBookings } from "@/lib/queries";
import type { Booking } from "@/lib/types";
import { dateTime } from "@/lib/format";
import {
  Button, Card, CardBody, EmptyState, ErrorState, LoadingBlock, PageHeader, StatusBadge, Table,
} from "@/components/ui";

export default function FacultyBookings() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["bookings", "mine"],
    queryFn: () => fetchBookings(),
  });
  const bookings = asList<Booking>(data);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageHeader title="My instrument bookings" subtitle="Review your instrument reservations and request another time slot." />
        <Link to="/equipment">
          <Button>Browse equipment</Button>
        </Link>
      </div>

      <Card>
        {isLoading ? (
          <LoadingBlock />
        ) : isError ? (
          <ErrorState error={error} />
        ) : bookings.length === 0 ? (
          <CardBody>
            <EmptyState
              icon={<CalendarCheck className="h-6 w-6" />}
              title="No bookings yet"
              description="Browse equipment and request an available instrument slot."
            />
          </CardBody>
        ) : (
          <Table>
            <thead>
              <tr>
                <th className="th">Instrument</th>
                <th className="th">Start</th>
                <th className="th">End</th>
                <th className="th">Purpose</th>
                <th className="th">Status</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((booking) => (
                <tr key={booking.id}>
                  <td className="td">
                    <Link to={`/instruments/${booking.instrumentId}`} className="font-medium text-brand-700 hover:underline">
                      {booking.instrument?.name ?? "Instrument"}
                    </Link>
                  </td>
                  <td className="td">{dateTime(booking.startAt)}</td>
                  <td className="td">{dateTime(booking.endAt)}</td>
                  <td className="td">{booking.purpose || "-"}</td>
                  <td className="td"><StatusBadge status={booking.status} /></td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </main>
  );
}
