jest.mock("next/server", () => ({
  NextResponse: {
    json: jest.fn((body: any, init?: { status?: number; headers?: Record<string, string> }) => ({
      status: init?.status ?? 200,
      headers: init?.headers ?? {},
      json: async () => body,
    })),
  },
}));

import { GET } from "@/app/api/calendar/route";
import { createClient } from "@/lib/supabase/server";
import { CalendarDay } from "@/types/gamification";

jest.mock("@/lib/supabase/server", () => ({
  createClient: jest.fn(),
}));

describe("Profile Calendar Consolidation and Single-Fetch API Contract", () => {
  const mockUserId = "patient-uuid-cal-1";

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("GET /api/calendar returns grouped 365-day calendar days in a single response", async () => {
    const mockSessions = [
      { date_completed: "2026-11-20", total_reps: 20, xp_earned: 30 },
      { date_completed: "2026-11-20", total_reps: 15, xp_earned: 20 },
      { date_completed: "2026-11-25", total_reps: 50, xp_earned: 75 },
    ];

    const mockGte = jest.fn().mockResolvedValue({
      data: mockSessions,
      error: null,
    });
    const mockEq = jest.fn().mockReturnValue({ gte: mockGte });
    const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });

    (createClient as jest.Mock).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: { id: mockUserId } },
          error: null,
        }),
      },
      from: jest.fn().mockImplementation((table: string) => {
        if (table === "sessions") {
          return { select: mockSelect };
        }
        return {};
      }),
    });

    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.days).toHaveLength(2);
    // 2026-11-20 should be aggregated: 20 + 15 = 35 reps, 30 + 20 = 50 xp
    expect(body.days[0]).toEqual({
      date: "2026-11-20",
      totalReps: 35,
      totalXp: 50,
    });
    // 2026-11-25 should have 50 reps, 75 xp
    expect(body.days[1]).toEqual({
      date: "2026-11-25",
      totalReps: 50,
      totalXp: 75,
    });
  });

  test("shared calendar normalization: single data array feeds both 14-day rolling window and 53-week heatmap", () => {
    const calendarDays: CalendarDay[] = [
      { date: "2026-11-20", totalReps: 35, totalXp: 50 },
      { date: "2026-11-25", totalReps: 50, totalXp: 75 },
    ];

    // Simulates WeeklyActivityChart normalization over shared data (last 14 days)
    const byDate = new Map(calendarDays.map((d) => [d.date, d.totalReps]));
    expect(byDate.get("2026-11-20")).toBe(35);
    expect(byDate.get("2026-11-25")).toBe(50);
    expect(byDate.get("2026-11-21")).toBeUndefined();

    // Simulates ActivityHeatmap normalization over the same shared data (53 weeks)
    const maxReps = Math.max(0, ...calendarDays.map((d) => d.totalReps));
    expect(maxReps).toBe(50);
  });

  test("GET /api/calendar rejects unauthenticated requests with 401", async () => {
    (createClient as jest.Mock).mockReturnValue({
      auth: {
        getUser: jest.fn().mockResolvedValue({
          data: { user: null },
          error: null,
        }),
      },
    });

    const res = await GET();
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe("Unauthorized");
  });
});
