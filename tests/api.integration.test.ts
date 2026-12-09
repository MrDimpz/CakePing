import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { parseSlashCommandInput } from '../src/services/discordBot.ts';
import { issueJwtSession } from '../src/services/jwtSession.ts';

describe('Discord slash command parser', () => {
  it('parses /birthday set with quoted notes and timezone', () => {
    const parsed = parseSlashCommandInput(
      '/birthday set user:elena_r date:1997-08-19 timezone:UTC+02:00 notes:"Design lead"'
    );
    expect(parsed).toEqual({
      subcommand: 'set',
      args: {
        user: 'elena_r',
        date: '1997-08-19',
        timezone: 'UTC+02:00',
        notes: 'Design lead',
      },
    });
  });

  it('parses positional shorthand for upcoming and remove', () => {
    expect(parseSlashCommandInput('/birthday upcoming 14')).toEqual({
      subcommand: 'upcoming',
      args: { days: '14' },
    });
    expect(parseSlashCommandInput('/birthday remove alice_w')).toEqual({
      subcommand: 'remove',
      args: { user: 'alice_w' },
    });
  });

  it('parses /birthday panel for posting the interactive button card', () => {
    expect(parseSlashCommandInput('/birthday panel')).toEqual({
      subcommand: 'panel',
      args: {},
    });
  });

  it('rejects non-/birthday commands', () => {
    expect(parseSlashCommandInput('/other command')).toBeNull();
  });
});

describe('Express REST API integration tests', () => {
  const app = createApp();

  it('returns healthy status from GET /api/health', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('blocks unauthenticated access to protected routes with 401', async () => {
    const guildsRes = await request(app).get('/api/guilds');
    expect(guildsRes.status).toBe(401);

    const logsRes = await request(app).get('/api/logs');
    expect(logsRes.status).toBe(401);

    const metaRes = await request(app).get('/api/meta');
    expect(metaRes.status).toBe(401);
  });

  it('authenticates with valid JWT, refreshes, and revokes on logout', async () => {
    const session = issueJwtSession({
      uid: 'integration_admin_uid',
      email: 'integration@example.com',
      displayName: 'Integration Admin',
      role: 'admin',
    });

    const metaRes = await request(app)
      .get('/api/meta')
      .set('Authorization', `Bearer ${session.token}`);
    expect(metaRes.status).toBe(200);
    expect(metaRes.body.user.uid).toBe('integration_admin_uid');
    expect(Array.isArray(metaRes.body.timezones)).toBe(true);
    expect(Array.isArray(metaRes.body.slashCommands)).toBe(true);

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Authorization', `Bearer ${session.token}`);
    expect(refreshRes.status).toBe(200);
    expect(typeof refreshRes.body.token).toBe('string');

    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${session.token}`);
    expect(logoutRes.status).toBe(200);

    // Revoked JWT must now be rejected
    const afterLogoutRes = await request(app)
      .get('/api/meta')
      .set('Authorization', `Bearer ${session.token}`);
    expect(afterLogoutRes.status).toBe(401);
  });

  it('validates request payloads and rejects invalid dates or slash commands with 400', async () => {
    const session = issueJwtSession({
      uid: 'validation_admin_uid',
      email: 'validator@example.com',
      role: 'admin',
    });

    const badDateRes = await request(app)
      .post('/api/guilds/1/birthdays')
      .set('Authorization', `Bearer ${session.token}`)
      .send({
        username: 'alice',
        birthMonth: 2,
        birthDay: 30,
        timezoneOffset: 0,
      });
    expect(badDateRes.status).toBe(400);
    expect(badDateRes.body.error).toMatch(/Invalid calendar date/i);

    const badSlashRes = await request(app)
      .post('/api/guilds/1/slash-commands')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ command: '/unknown test' });
    expect(badSlashRes.status).toBe(400);
    expect(badSlashRes.body.error).toMatch(/\/birthday/i);
  });

  it('validates public shareable submission endpoints and enforces auth on admin intake routes', async () => {
    // Malformed slugs rejected with 404 before DB lookup
    const badSlugGet = await request(app).get('/api/submit/bad!slug');
    expect(badSlugGet.status).toBe(404);

    const badSlugPost = await request(app)
      .post('/api/submit/bad!slug')
      .send({ username: 'member1', birthMonth: 4, birthDay: 15, timezoneOffset: 0 });
    expect(badSlugPost.status).toBe(404);

    // Invalid calendar date on public form rejected with 400
    const badDatePublic = await request(app)
      .post('/api/submit/validSlug123456')
      .send({ username: 'member1', birthMonth: 2, birthDay: 30, timezoneOffset: 0 });
    expect(badDatePublic.status).toBe(400);
    expect(badDatePublic.body.error).toMatch(/Invalid calendar date/i);

    // Admin self-service endpoints must require authentication
    const unauthSubmissions = await request(app).get('/api/guilds/1/submissions');
    expect(unauthSubmissions.status).toBe(401);

    const unauthRotate = await request(app).post('/api/guilds/1/submission-link/rotate');
    expect(unauthRotate.status).toBe(401);

    const unauthPanel = await request(app).post('/api/guilds/1/discord-panel');
    expect(unauthPanel.status).toBe(401);

    const unauthModalTest = await request(app)
      .post('/api/guilds/1/discord-modal-test')
      .send({ username: 'member1', dateInput: '1998-04-15' });
    expect(unauthModalTest.status).toBe(401);

    // Authenticated modal test with missing required dateInput returns 400
    const session = issueJwtSession({
      uid: 'intake_validator_uid',
      email: 'intake@example.com',
      role: 'admin',
    });
    const invalidModalPayload = await request(app)
      .post('/api/guilds/1/discord-modal-test')
      .set('Authorization', `Bearer ${session.token}`)
      .send({ username: 'member1', dateInput: '' });
    expect(invalidModalPayload.status).toBe(400);
  });
});
