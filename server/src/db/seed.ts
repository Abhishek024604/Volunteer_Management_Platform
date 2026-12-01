import bcrypt from 'bcryptjs';
import { DateTime } from 'luxon';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Pool } from 'pg';
import { env } from '../config.js';
import { runMigrations } from './migrate.js';
import { createPool, withTransaction } from './pool.js';

export async function seedDatabase(pool: Pool, orgTimezone = env.ORG_TIMEZONE): Promise<void> {
  await runMigrations(pool);

  const coordHash = await bcrypt.hash('coordinator123', 10);
  const volHash = await bcrypt.hash('volunteer123', 10);

  await withTransaction(pool, async (client) => {
    // Clear existing data in dependency order (delete shift_events only via TRUNCATE)
    await client.query(
      `TRUNCATE alert_dismissals, shift_events, signups, shifts, program_members, programs, users RESTART IDENTITY CASCADE`
    );

    const insertUser = async (email: string, hash: string, name: string, role: 'coordinator' | 'volunteer') => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) RETURNING id`,
        [email, hash, name, role]
      );
      return res.rows[0].id;
    };

    const mayaId = await insertUser('maya@harbor.org', coordHash, 'Maya Lin', 'coordinator');
    const jordanId = await insertUser('jordan@harbor.org', volHash, 'Jordan Reed', 'volunteer');
    const priyaId = await insertUser('priya@harbor.org', volHash, 'Priya Nair', 'volunteer');
    const marcusId = await insertUser('marcus@harbor.org', volHash, 'Marcus Vance', 'volunteer');
    const hannahId = await insertUser('hannah@harbor.org', volHash, 'Hannah Kim', 'volunteer');
    const liamId = await insertUser('liam@harbor.org', volHash, 'Liam Grant', 'volunteer');
    const devonId = await insertUser('devon@harbor.org', volHash, 'Devon Brooks', 'volunteer');

    const insertProgram = async (name: string, description: string, archivedAt: Date | null = null) => {
      const res = await client.query<{ id: string }>(
        `INSERT INTO programs (name, description, archived_at) VALUES ($1, $2, $3) RETURNING id`,
        [name, description, archivedAt]
      );
      return res.rows[0].id;
    };

    const pantryId = await insertProgram(
      'Community Food Pantry',
      'Weekly sorting, dry-goods packing, and neighborhood distribution out of Oak St Warehouse.'
    );
    const trailId = await insertProgram(
      'Weekend Trail Cleanup',
      'Invasive brush clearing, litter sweep, and creek bank stabilization across Cedar Ridge Park.'
    );
    const tutorId = await insertProgram(
      'Youth Tutoring Drive',
      'After-school math labs and reading buddies for grades 3–8 at Central Library.'
    );
    const mealsId = await insertProgram(
      'Senior Meal Delivery',
      'Hot lunch prep and neighborhood drop-offs for homebound seniors from Northside Hub.'
    );
    const summerId = await insertProgram(
      'Summer Park Festival',
      'Seasonal booth staffing and stage setup. Archived after wrap-up; historical shifts and logs preserved.',
      DateTime.now().setZone(orgTimezone).minus({ days: 45 }).toJSDate()
    );

    const addMember = async (programId: string, userId: string) => {
      await client.query(`INSERT INTO program_members (program_id, user_id) VALUES ($1, $2)`, [programId, userId]);
    };

    // Memberships
    for (const u of [jordanId, priyaId, marcusId, devonId]) await addMember(pantryId, u);
    for (const u of [jordanId, liamId]) await addMember(trailId, u);
    for (const u of [hannahId, priyaId]) await addMember(tutorId, u);
    for (const u of [marcusId, liamId]) await addMember(mealsId, u);
    await addMember(summerId, priyaId);

    const nowLocal = DateTime.now().setZone(orgTimezone);

    const createSeedShift = async (opts: {
      programId: string;
      title: string;
      dayOffset?: number;
      exactDate?: string;
      hour: number;
      minute?: number;
      durationMin: number;
      location: string;
      req: number;
      closed?: boolean;
      signups?: Array<{ userId: string; createdAtOffsetDays?: number; by?: string }>;
      note?: string;
    }) => {
      const baseDay = opts.exactDate
        ? DateTime.fromISO(opts.exactDate, { zone: orgTimezone }).startOf('day')
        : nowLocal.startOf('day').plus({ days: opts.dayOffset ?? 0 });
      const startDt = baseDay.set({
        hour: opts.hour,
        minute: opts.minute ?? 0,
        second: 0,
        millisecond: 0,
      });
      const startsAt = startDt.toUTC().toJSDate();
      const endsAt = new Date(startsAt.getTime() + opts.durationMin * 60_000);
      const closedAt = opts.closed ? new Date(endsAt.getTime() + 15 * 60_000) : null;

      const sRes = await client.query<{ id: string }>(
        `INSERT INTO shifts (program_id, title, starts_at, duration_min, ends_at, location, required_headcount, closed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (program_id, starts_at) WHERE deleted_at IS NULL DO NOTHING
         RETURNING id`,
        [opts.programId, opts.title, startsAt, opts.durationMin, endsAt, opts.location, opts.req, closedAt]
      );
      if (sRes.rows.length === 0) return '';
      const shiftId = sRes.rows[0].id;

      await client.query(
        `INSERT INTO shift_events (shift_id, type, actor_id, new_state, note, created_at)
         VALUES ($1, 'created', $2, 'open', $3, $4)`,
        [shiftId, mayaId, `Required headcount: ${opts.req} at ${opts.location}`, new Date(startsAt.getTime() - 7 * 86400_000)]
      );

      const signups = opts.signups ?? [];
      let count = 0;
      const stateFor = (n: number) => (n === 0 ? 'open' : n < opts.req ? 'partial' : 'filled');

      for (const sg of signups) {
        const prev = stateFor(count);
        const createdAt = sg.createdAtOffsetDays !== undefined
          ? nowLocal.plus({ days: sg.createdAtOffsetDays }).toUTC().toJSDate()
          : new Date(startsAt.getTime() - 2 * 86400_000);
        await client.query(
          `INSERT INTO signups (shift_id, volunteer_id, status, time_range, created_by, created_at)
           VALUES ($1, $2, 'active', tstzrange($3, $4, '[)'), $5, $6)`,
          [shiftId, sg.userId, startsAt, endsAt, sg.by ?? sg.userId, createdAt]
        );
        await client.query(
          `INSERT INTO shift_events (shift_id, type, actor_id, subject_user_id, created_at)
           VALUES ($1, 'signup', $2, $3, $4)`,
          [shiftId, sg.by ?? sg.userId, sg.userId, createdAt]
        );
        count += 1;
        const next = stateFor(count);
        if (next !== prev) {
          await client.query(
            `INSERT INTO shift_events (shift_id, type, actor_id, old_state, new_state, created_at)
             VALUES ($1, 'state_changed', $2, $3, $4, $5)`,
            [shiftId, sg.by ?? sg.userId, prev, next, createdAt]
          );
        }
      }

      if (opts.note) {
        await client.query(
          `INSERT INTO shift_events (shift_id, type, actor_id, note)
           VALUES ($1, 'note', $2, $3)`,
          [shiftId, mayaId, opts.note]
        );
      }

      if (opts.closed && closedAt) {
        const prev = stateFor(count);
        await client.query(
          `INSERT INTO shift_events (shift_id, type, actor_id, note, created_at)
           VALUES ($1, 'closed', $2, 'Shift closed after scheduled end time', $3)`,
          [shiftId, mayaId, closedAt]
        );
        await client.query(
          `INSERT INTO shift_events (shift_id, type, actor_id, old_state, new_state, created_at)
           VALUES ($1, 'state_changed', $2, $3, 'closed', $4)`,
          [shiftId, mayaId, prev, closedAt]
        );
      }

      return shiftId;
    };

    // Historical closed shifts across last 7 weeks (for 8-week chart & hours)
    for (const weeksAgo of [6, 5, 4, 3, 2, 1]) {
      await createSeedShift({
        programId: pantryId,
        title: `Pantry Sort (W-${weeksAgo})`,
        dayOffset: -weeksAgo * 7,
        hour: 9,
        durationMin: 180,
        location: 'Oak St Warehouse',
        req: 2,
        closed: true,
        signups: [
          { userId: jordanId, createdAtOffsetDays: -weeksAgo * 7 - 2 },
          { userId: priyaId, createdAtOffsetDays: -weeksAgo * 7 - 1 },
        ],
      });
      await createSeedShift({
        programId: trailId,
        title: `Trail Sweep (W-${weeksAgo})`,
        dayOffset: -weeksAgo * 7 + 1,
        hour: 10,
        durationMin: 150,
        location: 'Cedar Ridge Park',
        req: 2,
        closed: true,
        signups: [{ userId: liamId, createdAtOffsetDays: -weeksAgo * 7 }],
      });
    }

    // Past shift from earlier today/yesterday (eligible to close if elapsed)
    await createSeedShift({
      programId: tutorId,
      title: 'Math Homework Lab',
      dayOffset: -1,
      hour: 15,
      minute: 30,
      durationMin: 120,
      location: 'Central Library',
      req: 2,
      closed: true,
      signups: [
        { userId: hannahId, createdAtOffsetDays: -3 },
        { userId: priyaId, createdAtOffsetDays: -2, by: mayaId },
      ],
    });

    // Upcoming within 3 days (Triggers Understaffed Alerts - Goal 10)
    await createSeedShift({
      programId: pantryId,
      title: 'Morning Pantry Packing',
      dayOffset: 1,
      hour: 8,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 4,
      signups: [],
      note: 'Loading dock B opens at 7:45 AM; bring work gloves.',
    });

    await createSeedShift({
      programId: trailId,
      title: 'South Trail Clearing',
      dayOffset: 2,
      hour: 9,
      durationMin: 240,
      location: 'Cedar Ridge Park',
      req: 4,
      signups: [
        { userId: liamId, createdAtOffsetDays: -1 },
      ],
      note: 'Meet at South Gate trailhead; loppers and gloves provided.',
    });

    // Partially filled alert within 3 days that was dismissed
    const dismissedAlertShiftId = await createSeedShift({
      programId: tutorId,
      title: 'Reading Buddies Session',
      dayOffset: 2,
      hour: 16,
      durationMin: 120,
      location: 'Central Library',
      req: 3,
      signups: [{ userId: hannahId, createdAtOffsetDays: -1 }],
    });
    await client.query(
      `INSERT INTO alert_dismissals (shift_id, dismissed_by, dismissed_at) VALUES ($1, $2, now())`,
      [dismissedAlertShiftId, mayaId]
    );

    // Filled shift within 3 days (cancelling Jordan or Priya drops it to Partial!)
    await createSeedShift({
      programId: pantryId,
      title: 'Afternoon Distribution',
      dayOffset: 2,
      hour: 13,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 2,
      signups: [
        { userId: jordanId, createdAtOffsetDays: 0 },
        { userId: marcusId, createdAtOffsetDays: 0 },
      ],
    });

    // Overlapping pair at +4 days (outside 3-day alert window, great for overlap test in UI!)
    await createSeedShift({
      programId: pantryId,
      title: 'Weekend Bulk Unload',
      dayOffset: 4,
      hour: 9,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 3,
      signups: [
        { userId: jordanId, createdAtOffsetDays: 0 },
        { userId: priyaId, createdAtOffsetDays: 0, by: mayaId },
      ],
    });

    await createSeedShift({
      programId: trailId,
      title: 'Creek Bank Restoration',
      dayOffset: 4,
      hour: 10,
      durationMin: 180,
      location: 'Cedar Ridge Park',
      req: 4,
      signups: [{ userId: liamId, createdAtOffsetDays: 0 }],
    });

    // Open shift at +5 days (outside 3-day alert window)
    await createSeedShift({
      programId: mealsId,
      title: 'Route B Meal Delivery',
      dayOffset: 5,
      hour: 11,
      minute: 30,
      durationMin: 150,
      location: 'Northside Hub',
      req: 2,
      signups: [],
    });

    // Dec 4 (Fri) — Filled shifts so they populate the week grid without altering 3-day alerts
    await createSeedShift({
      programId: mealsId,
      title: 'Friday Meal Prep',
      exactDate: '2026-12-04',
      hour: 10,
      durationMin: 150,
      location: 'Northside Hub',
      req: 2,
      signups: [
        { userId: marcusId, createdAtOffsetDays: 0 },
        { userId: liamId, createdAtOffsetDays: 0 },
      ],
    });

    await createSeedShift({
      programId: tutorId,
      title: 'Friday Homework Club',
      exactDate: '2026-12-04',
      hour: 15,
      minute: 30,
      durationMin: 120,
      location: 'Central Library',
      req: 2,
      signups: [
        { userId: hannahId, createdAtOffsetDays: 0 },
        { userId: priyaId, createdAtOffsetDays: 0, by: mayaId },
      ],
    });

    // Distributed shifts across Dec 7 – Dec 15, 2026
    await createSeedShift({
      programId: pantryId,
      title: 'Monday Intake & Sorting',
      exactDate: '2026-12-07',
      hour: 8,
      minute: 30,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 3,
      signups: [{ userId: priyaId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: tutorId,
      title: 'After-School Math Lab',
      exactDate: '2026-12-07',
      hour: 16,
      durationMin: 120,
      location: 'Central Library',
      req: 3,
      signups: [{ userId: hannahId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Tuesday Pantry Restock',
      exactDate: '2026-12-08',
      hour: 9,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 4,
      signups: [{ userId: jordanId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: mealsId,
      title: 'Midday Meal Route A',
      exactDate: '2026-12-08',
      hour: 11,
      durationMin: 150,
      location: 'Northside Hub',
      req: 2,
      signups: [],
    });

    await createSeedShift({
      programId: trailId,
      title: 'Midweek Brush Clearing',
      exactDate: '2026-12-09',
      hour: 8,
      minute: 30,
      durationMin: 180,
      location: 'Cedar Ridge Park',
      req: 3,
      signups: [{ userId: liamId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Wednesday Cold Storage Sort',
      exactDate: '2026-12-09',
      hour: 13,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 2,
      signups: [
        { userId: priyaId, createdAtOffsetDays: 0 },
        { userId: marcusId, createdAtOffsetDays: 0, by: mayaId },
      ],
    });

    await createSeedShift({
      programId: mealsId,
      title: 'Thursday Wellness Drop-Off',
      exactDate: '2026-12-10',
      hour: 10,
      minute: 30,
      durationMin: 150,
      location: 'Northside Hub',
      req: 2,
      signups: [{ userId: marcusId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: tutorId,
      title: 'Mid-Month Study Hall',
      exactDate: '2026-12-10',
      hour: 16,
      durationMin: 120,
      location: 'Central Library',
      req: 3,
      signups: [
        { userId: hannahId, createdAtOffsetDays: 0 },
        { userId: priyaId, createdAtOffsetDays: 0, by: mayaId },
      ],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Friday Family Box Packing',
      exactDate: '2026-12-11',
      hour: 14,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 4,
      signups: [
        { userId: jordanId, createdAtOffsetDays: 0 },
        { userId: priyaId, createdAtOffsetDays: 0 },
      ],
    });

    await createSeedShift({
      programId: tutorId,
      title: 'Peer Reading Circle',
      exactDate: '2026-12-11',
      hour: 15,
      minute: 30,
      durationMin: 120,
      location: 'Central Library',
      req: 3,
      signups: [],
    });

    await createSeedShift({
      programId: trailId,
      title: 'Ridge Bridge Maintenance',
      exactDate: '2026-12-12',
      hour: 9,
      durationMin: 240,
      location: 'Cedar Ridge Park',
      req: 4,
      signups: [],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Saturday Community Market',
      exactDate: '2026-12-12',
      hour: 10,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 3,
      signups: [
        { userId: jordanId, createdAtOffsetDays: 0 },
        { userId: priyaId, createdAtOffsetDays: 0 },
        { userId: marcusId, createdAtOffsetDays: 0, by: mayaId },
      ],
    });

    await createSeedShift({
      programId: trailId,
      title: 'Creek Stewardship Walk',
      exactDate: '2026-12-13',
      hour: 10,
      durationMin: 180,
      location: 'Cedar Ridge Park',
      req: 3,
      signups: [{ userId: liamId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: mealsId,
      title: 'Sunday Hot Lunch Route',
      exactDate: '2026-12-13',
      hour: 11,
      minute: 30,
      durationMin: 150,
      location: 'Northside Hub',
      req: 2,
      signups: [{ userId: marcusId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: mealsId,
      title: 'Monday Pantry-to-Home Prep',
      exactDate: '2026-12-14',
      hour: 10,
      durationMin: 180,
      location: 'Northside Hub',
      req: 3,
      signups: [{ userId: marcusId, createdAtOffsetDays: 0 }],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Produce & Dry Goods Intake',
      exactDate: '2026-12-14',
      hour: 14,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 3,
      signups: [],
    });

    await createSeedShift({
      programId: pantryId,
      title: 'Mid-Month Pantry Receiving',
      exactDate: '2026-12-15',
      hour: 8,
      durationMin: 180,
      location: 'Oak St Warehouse',
      req: 4,
      signups: [
        { userId: priyaId, createdAtOffsetDays: 0 },
        { userId: marcusId, createdAtOffsetDays: 0, by: mayaId },
      ],
      note: 'Morning produce delivery arrives at 8:00 AM sharp.',
    });

    await createSeedShift({
      programId: tutorId,
      title: 'STEM & Reading Workshop',
      exactDate: '2026-12-15',
      hour: 16,
      durationMin: 120,
      location: 'Central Library',
      req: 3,
      signups: [{ userId: hannahId, createdAtOffsetDays: 0 }],
    });

    // Archived program historical shift
    await createSeedShift({
      programId: summerId,
      title: 'Festival Stage & Booths',
      dayOffset: -50,
      hour: 10,
      durationMin: 360,
      location: 'Riverside Lawn',
      req: 1,
      closed: true,
      signups: [{ userId: priyaId, createdAtOffsetDays: -55 }],
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = createPool(env.DIRECT_URL || env.DATABASE_URL);
  seedDatabase(pool)
    .then(() => {
      console.log('Seeded Harbor database successfully.');
      return pool.end();
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
