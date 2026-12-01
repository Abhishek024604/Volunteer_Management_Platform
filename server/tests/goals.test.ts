import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { startTestDatabase, type TestDbHandle } from './helpers/pgSandbox.js';

describe('Harbor Volunteer Scheduling — Goals G1–G10', () => {
  let db: TestDbHandle;
  let fakeNow = new Date('2026-12-01T15:00:00Z'); // Tue Dec 1, 2026 09:00 America/Chicago
  let app: ReturnType<typeof createApp>;

  let coordId: string;
  let vol1Id: string;
  let vol2Id: string;
  let vol3Id: string;
  let extraVolIds: string[] = [];

  beforeAll(async () => {
    db = await startTestDatabase();
    app = createApp({
      pool: db.pool,
      orgTimezone: 'America/Chicago',
      clock: () => fakeNow,
    });
  }, 60_000);

  afterAll(async () => {
    await db?.stop();
  });

  beforeEach(async () => {
    fakeNow = new Date('2026-12-01T15:00:00Z');
    await db.pool.query(
      `TRUNCATE alert_dismissals, shift_events, signups, shifts, program_members, programs, users RESTART IDENTITY CASCADE`
    );

    const hash = await bcrypt.hash('pass1234', 4);
    const insUser = async (email: string, name: string, role: 'coordinator' | 'volunteer') => {
      const r = await db.pool.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, name, role) VALUES ($1, $2, $3, $4) RETURNING id`,
        [email, hash, name, role]
      );
      return r.rows[0].id;
    };

    coordId = await insUser('coord@harbor.org', 'Maya Coord', 'coordinator');
    vol1Id = await insUser('v1@harbor.org', 'Vol One', 'volunteer');
    vol2Id = await insUser('v2@harbor.org', 'Vol Two', 'volunteer');
    vol3Id = await insUser('v3@harbor.org', 'Vol Three', 'volunteer');

    extraVolIds = [];
    for (let i = 4; i <= 12; i++) {
      extraVolIds.push(await insUser(`v${i}@harbor.org`, `Vol ${i}`, 'volunteer'));
    }
  });

  async function loginAs(email: string) {
    const agent = request.agent(app);
    const res = await agent.post('/api/auth/login').send({ email, password: 'pass1234' });
    expect(res.status).toBe(200);
    return agent;
  }

  it('G1 auth: supports self-service volunteer registration, duplicate/role guards, and login/logout', async () => {
    const agent = request.agent(app);

    // Reject self-assigning coordinator role
    const escalRes = await agent.post('/api/auth/register').send({
      name: 'Sneaky User',
      email: 'sneaky@harbor.org',
      password: 'password123',
      role: 'coordinator',
    });
    expect(escalRes.status).toBe(400);

    // Valid signup creates volunteer and sets httpOnly session cookie
    const regRes = await agent.post('/api/auth/register').send({
      name: 'Alex Rivera',
      email: 'Alex.Rivera@Harbor.org',
      password: 'password123',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.user.role).toBe('volunteer');
    expect(regRes.body.user.email).toBe('alex.rivera@harbor.org');

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.name).toBe('Alex Rivera');

    // Duplicate email (case-insensitive) rejected
    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Alex Two',
      email: 'alex.rivera@harbor.org',
      password: 'password123',
    });
    expect(dupRes.status).toBe(409);

    // Logout clears session, wrong password rejected, right password logs back in
    await agent.post('/api/auth/logout');
    expect((await agent.get('/api/auth/me')).status).toBe(401);
    expect(
      (await agent.post('/api/auth/login').send({ email: 'alex.rivera@harbor.org', password: 'wrong' })).status
    ).toBe(401);
    expect(
      (await agent.post('/api/auth/login').send({ email: 'alex.rivera@harbor.org', password: 'password123' })).status
    ).toBe(200);

    // Coordinator promotion & creation flow
    const coord = await loginAs('coord@harbor.org');
    const newUserId = regRes.body.user.id;

    // Volunteer cannot promote or create coordinators
    expect((await agent.patch(`/api/volunteers/${newUserId}/role`).send({ role: 'coordinator' })).status).toBe(403);
    expect(
      (
        await agent.post('/api/volunteers/coordinators').send({
          name: 'Another Coord',
          email: 'another@harbor.org',
          password: 'password123',
        })
      ).status
    ).toBe(403);

    // Coordinator cannot change own role
    expect((await coord.patch(`/api/volunteers/${coordId}/role`).send({ role: 'volunteer' })).status).toBe(409);

    // Promote Alex to coordinator -> /me refreshes session cookie so Alex immediately gains coordinator access
    const promRes = await coord.patch(`/api/volunteers/${newUserId}/role`).send({ role: 'coordinator' });
    expect(promRes.status).toBe(200);
    expect(promRes.body.user.role).toBe('coordinator');

    const refreshedMe = await agent.get('/api/auth/me');
    expect(refreshedMe.status).toBe(200);
    expect(refreshedMe.body.user.role).toBe('coordinator');
    expect((await agent.post('/api/programs').send({ name: 'Promoted Program' })).status).toBe(201);

    // Create a new coordinator directly
    const createdCoord = await coord.post('/api/volunteers/coordinators').send({
      name: 'Samira Patel',
      email: 'samira@harbor.org',
      password: 'password123',
    });
    expect(createdCoord.status).toBe(201);
    expect(createdCoord.body.coordinator.role).toBe('coordinator');
  });

  it('G1 & G2 & G5: enforces coordinator-only endpoints, member visibility (404 non-member), and archive/restore', async () => {
    const coord = await loginAs('coord@harbor.org');
    const vol1 = await loginAs('v1@harbor.org');

    const p1Res = await coord.post('/api/programs').send({ name: 'Food Pantry', description: 'Packing' });
    expect(p1Res.status).toBe(201);
    const p1Id = p1Res.body.program.id;

    const p2Res = await coord.post('/api/programs').send({ name: 'Trail Crew', description: 'Parks' });
    expect(p2Res.status).toBe(201);
    const p2Id = p2Res.body.program.id;

    // Volunteer cannot create program, shift, or add members
    expect((await vol1.post('/api/programs').send({ name: 'Hack' })).status).toBe(403);
    expect(
      (
        await vol1.post('/api/shifts').send({
          programId: p1Id,
          date: '2026-12-03',
          startTime: '09:00',
          durationMin: 120,
          location: 'Warehouse',
          requiredHeadcount: 2,
        })
      ).status
    ).toBe(403);
    expect((await vol1.post(`/api/programs/${p1Id}/members`).send({ userId: vol1Id })).status).toBe(403);

    // Add vol1 only to p1
    expect((await coord.post(`/api/programs/${p1Id}/members`).send({ userId: vol1Id })).status).toBe(201);
    // M:N: add vol1 to p2 and remove again
    expect((await coord.post(`/api/programs/${p2Id}/members`).send({ userId: vol1Id })).status).toBe(201);
    expect((await coord.delete(`/api/programs/${p2Id}/members/${vol1Id}`)).status).toBe(200);

    // Volunteer sees only p1, and gets 404 on p2
    const volPrograms = await vol1.get('/api/programs');
    expect(volPrograms.body.programs.map((p: { id: string }) => p.id)).toEqual([p1Id]);
    expect((await vol1.get(`/api/programs/${p2Id}`)).status).toBe(404);

    // Create shift in p1, sign up vol1
    const sRes = await coord.post('/api/shifts').send({
      programId: p1Id,
      date: '2026-12-03',
      startTime: '09:00',
      durationMin: 120,
      location: 'Oak St',
      requiredHeadcount: 2,
    });
    expect(sRes.status).toBe(201);
    const shiftId = sRes.body.shift.id;
    expect((await vol1.post(`/api/shifts/${shiftId}/signups`).send({})).status).toBe(201);

    // Non-member signup rejected even by coordinator
    const nonMemberErr = await coord.post(`/api/shifts/${shiftId}/signups`).send({ volunteerId: vol2Id });
    expect(nonMemberErr.status).toBe(422);

    // Cannot remove member who has upcoming active signup
    const remBusy = await coord.delete(`/api/programs/${p1Id}/members/${vol1Id}`);
    expect(remBusy.status).toBe(409);

    // Archive then restore keeps shifts & signups intact
    expect((await coord.post(`/api/programs/${p1Id}/archive`)).status).toBe(200);
    expect((await coord.get('/api/programs')).body.programs).toHaveLength(1);
    expect((await vol1.get('/api/programs')).body.programs).toHaveLength(0);

    expect((await coord.post(`/api/programs/${p1Id}/restore`)).status).toBe(200);
    const restoredDetail = await coord.get(`/api/programs/${p1Id}`);
    expect(restoredDetail.status).toBe(200);
    expect(restoredDetail.body.shifts).toHaveLength(1);
    expect(restoredDetail.body.shifts[0].active_count).toBe(1);
  });

  it('G3 & G4: enforces derived fill states, concurrency (10 parallel on headcount 3), overlap exclusion, and close lock', async () => {
    const coord = await loginAs('coord@harbor.org');
    const vol1 = await loginAs('v1@harbor.org');
    const vol2 = await loginAs('v2@harbor.org');

    const p1 = (await coord.post('/api/programs').send({ name: 'P1' })).body.program.id;
    const p2 = (await coord.post('/api/programs').send({ name: 'P2' })).body.program.id;

    // Add all 12 volunteers to p1 and vol1 to p2
    for (const vid of [vol1Id, vol2Id, vol3Id, ...extraVolIds]) {
      await coord.post(`/api/programs/${p1}/members`).send({ userId: vid });
    }
    await coord.post(`/api/programs/${p2}/members`).send({ userId: vol1Id });

    // Invalid headcount <= 0 rejected
    expect(
      (
        await coord.post('/api/shifts').send({
          programId: p1,
          date: '2026-12-04',
          startTime: '09:00',
          durationMin: 120,
          location: 'Hub',
          requiredHeadcount: 0,
        })
      ).status
    ).toBe(400);

    // Create headcount-3 shift
    const s1Res = await coord.post('/api/shifts').send({
      programId: p1,
      date: '2026-12-04',
      startTime: '09:00',
      durationMin: 180,
      location: 'Hub A',
      requiredHeadcount: 3,
    });
    const s1 = s1Res.body.shift.id;
    expect(s1Res.body.shift.fill_state).toBe('open');

    // Reject manual fillState in PATCH
    const badPatch = await coord.patch(`/api/shifts/${s1}`).send({ fillState: 'filled' });
    expect(badPatch.status).toBe(400);

    // 10 parallel signups on headcount-3 shift -> exactly 3 succeed
    const agents = await Promise.all(
      ['v1@harbor.org', 'v2@harbor.org', 'v3@harbor.org', ...extraVolIds.map((_, idx) => `v${idx + 4}@harbor.org`)].map(
        (email) => loginAs(email)
      )
    );
    const results = await Promise.all(agents.map((a) => a.post(`/api/shifts/${s1}/signups`).send({})));
    const successes = results.filter((r) => r.status === 201);
    const failures = results.filter((r) => r.status === 409);
    expect(successes).toHaveLength(3);
    expect(failures).toHaveLength(agents.length - 3);

    const afterFill = await coord.get(`/api/shifts/${s1}`);
    expect(afterFill.body.shift.fill_state).toBe('filled');
    const winnerId: string = afterFill.body.shift.signups[0].volunteer_id;
    const otherAgent = winnerId === vol1Id ? vol2 : vol1;

    // Volunteer cannot cancel another's signup
    expect((await otherAgent.delete(`/api/shifts/${s1}/signups/${winnerId}`)).status).toBe(403);

    // Cancel winner via coordinator -> drops to partial
    const cancelRes = await coord.delete(`/api/shifts/${s1}/signups/${winnerId}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.fillState).toBe('partial');

    // Cross-program overlap rejection & back-to-back allowance for vol1 (assuming vol1 succeeded, or ensure vol1 is signed up)
    await vol1.post(`/api/shifts/${s1}/signups`).send({}); // either 201 or 409 if already signed up
    const overlapShift = (
      await coord.post('/api/shifts').send({
        programId: p2,
        date: '2026-12-04',
        startTime: '10:00',
        durationMin: 120,
        location: 'Park',
        requiredHeadcount: 2,
      })
    ).body.shift.id;
    const overlapRes = await vol1.post(`/api/shifts/${overlapShift}/signups`).send({});
    expect(overlapRes.status).toBe(409);

    // Back-to-back 12:00 - 14:00 is allowed
    const backToBackShift = (
      await coord.post('/api/shifts').send({
        programId: p2,
        date: '2026-12-04',
        startTime: '12:00',
        durationMin: 120,
        location: 'Park',
        requiredHeadcount: 2,
      })
    ).body.shift.id;
    expect((await vol1.post(`/api/shifts/${backToBackShift}/signups`).send({})).status).toBe(201);

    // Soft-deleting backToBackShift frees vol1's 12:00-14:00 window
    expect((await coord.delete(`/api/shifts/${backToBackShift}`)).status).toBe(200);
    const replacementShift = (
      await coord.post('/api/shifts').send({
        programId: p2,
        date: '2026-12-04',
        startTime: '12:00',
        durationMin: 120,
        location: 'Park B',
        requiredHeadcount: 2,
      })
    ).body.shift.id;
    expect((await vol1.post(`/api/shifts/${replacementShift}/signups`).send({})).status).toBe(201);

    // Close before ends_at is rejected
    expect((await coord.post(`/api/shifts/${s1}/close`)).status).toBe(409);

    // Advance clock past ends_at -> close succeeds, then signup & cancel are locked
    fakeNow = new Date('2026-12-04T19:00:00Z');
    const closeOk = await coord.post(`/api/shifts/${s1}/close`);
    expect(closeOk.status).toBe(200);
    expect(closeOk.body.fillState).toBe('closed');
    expect((await vol2.post(`/api/shifts/${s1}/signups`).send({})).status).toBe(409);
    expect((await vol1.delete(`/api/shifts/${s1}/signups`)).status).toBe(409);
  });

  it('G6, G7, G8: server-side search/pagination, recurring schedule + CSV export, and dashboard aggregates', async () => {
    const coord = await loginAs('coord@harbor.org');
    const vol1 = await loginAs('v1@harbor.org');

    const p1 = (await coord.post('/api/programs').send({ name: 'Food Pantry' })).body.program.id;
    const p2 = (await coord.post('/api/programs').send({ name: 'Tutoring' })).body.program.id;
    await coord.post(`/api/programs/${p1}/members`).send({ userId: vol1Id });
    await coord.post(`/api/programs/${p1}/members`).send({ userId: vol2Id });

    // Recurring 4-week Tuesday schedule with 1 holiday
    const recRes = await coord.post(`/api/programs/${p1}/recurring-shifts`).send({
      dayOfWeek: 2, // Tuesday
      startTime: '09:00',
      durationMin: 120,
      location: 'Oak Warehouse',
      requiredHeadcount: 2,
      startDate: '2026-12-01',
      endDate: '2026-12-22',
      holidays: ['2026-12-15'],
    });
    expect(recRes.status).toBe(201);
    expect(recRes.body.created).toHaveLength(3);
    expect(recRes.body.skipped).toEqual([{ date: '2026-12-15', reason: 'holiday' }]);

    // Re-running reports all 3 created dates as already_exists
    const rerun = await coord.post(`/api/programs/${p1}/recurring-shifts`).send({
      dayOfWeek: 2,
      startTime: '09:00',
      durationMin: 120,
      location: 'Oak Warehouse',
      requiredHeadcount: 2,
      startDate: '2026-12-01',
      endDate: '2026-12-22',
      holidays: ['2026-12-15'],
    });
    expect(rerun.body.created).toHaveLength(0);
    expect(rerun.body.skipped.filter((s: { reason: string }) => s.reason === 'already_exists')).toHaveLength(3);

    // Extra shift in p2 (invisible to vol1)
    await coord.post('/api/shifts').send({
      programId: p2,
      date: '2026-12-02',
      startTime: '14:00',
      durationMin: 60,
      location: 'Central Library',
      requiredHeadcount: 1,
    });

    // Sign vol1 up on first recurring shift (2 hours) and cancel vol2 to verify CSV excludes cancelled
    const firstShiftId = recRes.body.created[0].id;
    await vol1.post(`/api/shifts/${firstShiftId}/signups`).send({});
    await coord.post(`/api/shifts/${firstShiftId}/signups`).send({ volunteerId: vol2Id });
    await coord.delete(`/api/shifts/${firstShiftId}/signups/${vol2Id}`);

    const csvRes = await coord.get(`/api/programs/${p1}/roster.csv`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain('"Vol One","v1@harbor.org",1,2.00');
    expect(csvRes.text).toContain('"Vol Two","v2@harbor.org",0,0.00');

    // G6 server pagination + visibility
    const coordSearch = await coord.get('/api/shifts?q=Warehouse&page=1&pageSize=2');
    expect(coordSearch.body.total).toBe(3);
    expect(coordSearch.body.items).toHaveLength(2);

    const volSearch = await vol1.get('/api/shifts?q=Library');
    expect(volSearch.body.total).toBe(0);

    // G8 dashboard check
    const dash = await coord.get('/api/dashboard');
    expect(dash.status).toBe(200);
    expect(dash.body.headline.shiftsThisWeek).toBe(2); // Dec 1 (p1) + Dec 2 (p2)
    expect(dash.body.headline.openShiftsThisWeek).toBe(1); // p2 Dec 2
    expect(dash.body.headline.signupsThisWeek).toBe(1); // vol1 active signup
    expect(dash.body.signupsByWeek).toHaveLength(8);
  });

  it('G9 & G10: append-only shift_events trigger and alert dismissal / resurrection rules', async () => {
    const coord = await loginAs('coord@harbor.org');
    const vol1 = await loginAs('v1@harbor.org');

    const p1 = (await coord.post('/api/programs').send({ name: 'Alert Pantry' })).body.program.id;
    await coord.post(`/api/programs/${p1}/members`).send({ userId: vol1Id });

    // Shift 2 days out (inside 3-day window) and 5 days out (outside)
    const s2d = (
      await coord.post('/api/shifts').send({
        programId: p1,
        date: '2026-12-03',
        startTime: '10:00',
        durationMin: 120,
        location: 'Dock',
        requiredHeadcount: 1,
      })
    ).body.shift.id;

    await coord.post('/api/shifts').send({
      programId: p1,
      date: '2026-12-06',
      startTime: '10:00',
      durationMin: 120,
      location: 'Dock',
      requiredHeadcount: 1,
    });

    // Note + timeline check + trigger immutability
    await coord.post(`/api/shifts/${s2d}/notes`).send({ note: 'Bring gloves' });
    const detail = await coord.get(`/api/shifts/${s2d}`);
    expect(detail.body.shift.events.some((e: { type: string; note: string }) => e.type === 'note' && e.note === 'Bring gloves')).toBe(true);

    await expect(db.pool.query(`UPDATE shift_events SET note = 'tampered' WHERE shift_id = $1`, [s2d])).rejects.toThrow();
    await expect(db.pool.query(`DELETE FROM shift_events WHERE shift_id = $1`, [s2d])).rejects.toThrow();

    // Only s2d (2 days out) appears in alerts
    const a1 = await coord.get('/api/alerts');
    expect(a1.body.count).toBe(1);
    expect(a1.body.alerts[0].id).toBe(s2d);

    // Dismiss alert
    expect((await coord.post(`/api/alerts/${s2d}/dismiss`)).status).toBe(200);
    expect((await coord.get('/api/alerts')).body.count).toBe(0);

    // Advance clock 1 second, sign up (reaches Filled), then cancel (Filled -> Open) -> alert returns!
    fakeNow = new Date('2026-12-01T15:01:00Z');
    await vol1.post(`/api/shifts/${s2d}/signups`).send({});
    await vol1.delete(`/api/shifts/${s2d}/signups`);

    const a2 = await coord.get('/api/alerts');
    expect(a2.body.count).toBe(1);
    expect(a2.body.alerts[0].reappeared).toBe(true);

    // Can dismiss again cleanly (upsert)
    fakeNow = new Date('2026-12-01T15:02:00Z');
    expect((await coord.post(`/api/alerts/${s2d}/dismiss`)).status).toBe(200);
    expect((await coord.get('/api/alerts')).body.count).toBe(0);
  });
});
