import { getOrCreateProfile } from "@/lib/supabase/profile-server";
import {
  defaultInitialProfileStats,
  fetchProfileDetails,
} from "@/lib/supabase/profile";
import { SupabaseClient } from "@supabase/supabase-js";
import * as clientModule from "@/lib/supabase/client";

describe("Patient Profile Initialization and Safety Contracts", () => {
  describe("defaultInitialProfileStats", () => {
    test("returns strictly zeroed stats with initial Level 1 and null guardian fields", () => {
      const stats = defaultInitialProfileStats();
      expect(stats.xpTotal).toBe(0);
      expect(stats.currentStreak).toBe(0);
      expect(stats.longestStreak).toBe(0);
      expect(stats.level).toBe(1);
      expect(stats.lastSessionDate).toBeNull();
      expect(stats.age).toBeNull();
      expect(stats.guardianName).toBeNull();
      expect(stats.guardianRelation).toBeNull();
      expect(stats.guardianPhone).toBeNull();
      expect(stats.guardianEmail).toBeNull();
    });
  });

  describe("getOrCreateProfile (server-side)", () => {
    test("initializes new profile with zero stats and user ownership when no row exists", async () => {
      const mockInsertSingle = jest.fn().mockResolvedValue({
        data: {
          xp_total: 0,
          current_streak: 0,
          longest_streak: 0,
          last_session_date: null,
          level: 1,
          age: null,
          guardian_name: null,
        },
        error: null,
      });

      const mockInsertSelect = jest.fn().mockReturnValue({ maybeSingle: mockInsertSingle });
      const mockInsert = jest.fn().mockReturnValue({ select: mockInsertSelect });

      const mockSelectMaybeSingle = jest.fn().mockResolvedValue({
        data: null,
        error: null,
      });

      const mockSelectEq = jest.fn().mockReturnValue({ maybeSingle: mockSelectMaybeSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockSelectEq });

      const mockSupabase = {
        from: jest.fn().mockImplementation((table: string) => {
          if (table === "profiles") {
            return {
              select: mockSelect,
              insert: mockInsert,
            };
          }
          return {};
        }),
      } as unknown as SupabaseClient;

      const profile = await getOrCreateProfile(mockSupabase, "new-user-123");

      // Verify query by authenticated user ID
      expect(mockSelectEq).toHaveBeenCalledWith("user_id", "new-user-123");

      // Verify insert payload contains correct user ownership and zero statistics
      expect(mockInsert).toHaveBeenCalledWith({
        user_id: "new-user-123",
        xp_total: 0,
        current_streak: 0,
        longest_streak: 0,
        level: 1,
      });

      expect(profile.xpTotal).toBe(0);
      expect(profile.level).toBe(1);
      expect(profile.currentStreak).toBe(0);
    });

    test("preserves existing profile records and never overwrites nonzero XP or streaks", async () => {
      const existingRow = {
        xp_total: 450,
        current_streak: 5,
        longest_streak: 12,
        last_session_date: "2026-11-20",
        level: 3,
        age: 34,
        guardian_name: "Sarah Connor",
      };

      const mockInsert = jest.fn();
      const mockSelectMaybeSingle = jest.fn().mockResolvedValue({
        data: existingRow,
        error: null,
      });
      const mockSelectEq = jest.fn().mockReturnValue({ maybeSingle: mockSelectMaybeSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockSelectEq });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: mockSelect,
          insert: mockInsert,
        }),
      } as unknown as SupabaseClient;

      const profile = await getOrCreateProfile(mockSupabase, "existing-user-789");

      // Verify no insertion was performed
      expect(mockInsert).not.toHaveBeenCalled();

      // Verify existing values are completely preserved
      expect(profile.xpTotal).toBe(450);
      expect(profile.currentStreak).toBe(5);
      expect(profile.longestStreak).toBe(12);
      expect(profile.lastSessionDate).toBe("2026-11-20");
      expect(profile.level).toBe(3);
      expect(profile.guardianName).toBe("Sarah Connor");
    });

    test("handles concurrent insert race condition (23505 unique violation) by re-fetching gracefully", async () => {
      const mockSelectMaybeSingle = jest
        .fn()
        .mockResolvedValueOnce({ data: null, error: null })
        .mockResolvedValueOnce({
          data: {
            xp_total: 0,
            current_streak: 0,
            longest_streak: 0,
            last_session_date: null,
            level: 1,
          },
          error: null,
        });

      const mockSelectEq = jest.fn().mockReturnValue({ maybeSingle: mockSelectMaybeSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockSelectEq });

      const mockInsertSingle = jest.fn().mockResolvedValue({
        data: null,
        error: { code: "23505", message: "duplicate key value violates unique constraint" },
      });
      const mockInsertSelect = jest.fn().mockReturnValue({ maybeSingle: mockInsertSingle });
      const mockInsert = jest.fn().mockReturnValue({ select: mockInsertSelect });

      const mockSupabase = {
        from: jest.fn().mockReturnValue({
          select: mockSelect,
          insert: mockInsert,
        }),
      } as unknown as SupabaseClient;

      const profile = await getOrCreateProfile(mockSupabase, "race-user-456");

      expect(profile.xpTotal).toBe(0);
      expect(profile.level).toBe(1);
      expect(mockSelectMaybeSingle).toHaveBeenCalledTimes(2);
    });
  });

  describe("fetchProfileDetails (client-side diagnostic & recovery)", () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    test("returns AUTH_SESSION_MISSING error when no user session exists", async () => {
      jest.spyOn(clientModule, "createClient").mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: null }, error: null }),
          getSession: jest.fn().mockResolvedValue({ data: { session: null }, error: null }),
        },
      } as unknown as SupabaseClient);

      const result = await fetchProfileDetails();
      expect(result.profile).toBeNull();
      expect(result.errorCode).toBe("AUTH_SESSION_MISSING");
      expect(result.error).toContain("Authentication session not found");
    });

    test("recovers profile from core columns when full select encounters a schema/column error", async () => {
      const mockUser = { id: "user-with-legacy-schema" };

      const mockMaybeSingle = jest
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: { code: "42703", message: 'column "guardian_relation" does not exist' },
        })
        .mockResolvedValueOnce({
          data: {
            xp_total: 100,
            current_streak: 2,
            longest_streak: 4,
            last_session_date: "2026-11-27",
            level: 2,
          },
          error: null,
        });

      const mockEq = jest.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });

      jest.spyOn(clientModule, "createClient").mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null }),
        },
        from: jest.fn().mockReturnValue({ select: mockSelect }),
      } as unknown as SupabaseClient);

      const result = await fetchProfileDetails();
      expect(result.profile).not.toBeNull();
      expect(result.profile?.xpTotal).toBe(100);
      expect(result.profile?.level).toBe(2);
      expect(result.error).toBeUndefined();
    });

    test("reports genuine database query error without faking a successful write", async () => {
      const mockUser = { id: "user-db-error" };

      const mockMaybeSingle = jest.fn().mockResolvedValue({
        data: null,
        error: { code: "42P01", message: 'relation "profiles" does not exist' },
      });
      const mockEq = jest.fn().mockReturnValue({ maybeSingle: mockMaybeSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });

      jest.spyOn(clientModule, "createClient").mockReturnValue({
        auth: {
          getUser: jest.fn().mockResolvedValue({ data: { user: mockUser }, error: null }),
        },
        from: jest.fn().mockReturnValue({ select: mockSelect }),
      } as unknown as SupabaseClient);

      const result = await fetchProfileDetails();
      expect(result.profile).toBeNull();
      expect(result.errorCode).toBe("42P01");
      expect(result.error).toContain("Database query failed");
    });
  });
});
