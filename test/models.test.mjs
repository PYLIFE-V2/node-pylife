import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalize } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

test('strict TypeScript checks public payloads and narrows private responses by section', () => {
  const fixtures = readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8');
  const source = `
    import type * as M from '../src/models';
    import type { PylifeClient } from '../src';

    async function checkPersonalReads(client: PylifeClient, signal: AbortSignal) {
      const owner: number = (await client.getMe()).id;
      const balance: number = (await client.getMyOverview()).bankCents;
      const shared: boolean = (await client.getMyHouses())[0]!.shared;
      const players: number | null = (await client.getMyAchievements()).totalPlayers;
      const more: boolean = (await client.getMyNotifications({ page: 1, signal })).hasMore;
      const earnings = await client.getMyEarnings({ from: '2026-03-01', to: '2026-03-07', signal });
      const cents: number = earnings.rows[0]!.cents;
      const transfers = await client.getMyHistory('transfers', { before: 99, signal });
      const recipient: number | undefined = transfers.items[0]?.recipient?.id;
      const tuning = await client.getMyVehicleHistory(551, 'tuning');
      const removed: boolean | undefined = tuning.items[0]?.parts[0]?.removed;
      // @ts-expect-error Single-ended ranges are invalid.
      client.getMyEarnings({ to: '2026-03-07' });
      // @ts-expect-error A personal key cannot read login history.
      client.getMyHistory('logins');
      // @ts-expect-error Vehicle history does not accept account sections.
      client.getMyVehicleHistory(551, 'penalties');
      // @ts-expect-error A tuning event has no driver field.
      tuning.items[0]!.driver;
    }

    const responses: {
      getOnlinePlayers: M.OnlinePlayer[];
      searchPlayers: M.PlayerSummary[];
      getPlayer: M.Player;
      getPlayerPreview: M.PlayerSummary;
      getAvatar: M.Avatar;
      getOrganizations: M.OrganizationSummary[];
      getOrganization: M.Organization;
      getFactions: M.FactionSummary[];
      getFaction: M.Faction;
      getMarket: M.MarketListing[];
      getVehicle: M.Vehicle;
      getVehiclePreview: M.VehiclePreview;
      getHouses: M.HouseListItem[];
      getHouse: M.House;
      getGangZones: M.GangZone[];
      getGeneralLeaderboard: M.GeneralLeaderboard;
      getJobLeaderboard: M.JobLeaderboard;
    } = ${fixtures};

    const missing: M.MissingResource = { error: true };
    const failure: M.RequestError = { error: 'Invalid ID' };
    const guest: M.OnlinePlayer = { id: 0, uid: null, name: '' };
    const job: M.JobPositions = { '10': { uid: 42, login: 'Nova', total_money: '12300', points: 2 } };
    const expiry: string | null = responses.getOrganization.members[0]!.premium;
    const active: boolean = responses.getFaction.members[0]!.premium;

    // @ts-expect-error A preview can lack an active offer.
    const listing: M.MarketListing = responses.getVehiclePreview;
    // @ts-expect-error A house detail lacks the names included on list items.
    responses.getHouse.ownerLogin;
    // @ts-expect-error The model ordinal is only on full profiles.
    responses.getVehiclePreview.modelOrdinal;
    // @ts-expect-error A vehicle variant accepts at most two values.
    responses.getVehicle.variant = [0, 1, 255];
    // @ts-expect-error Job ranks start at 1.
    job['0'];
  `;

  // Compile a virtual consumer so JSON literals get contextual types without emitting test files.
  const file = fileURLToPath(new URL('./model-consumer.ts', import.meta.url));
  const options = {
    strict: true, exactOptionalPropertyTypes: true, noUncheckedIndexedAccess: true,
    module: ts.ModuleKind.Node16, target: ts.ScriptTarget.ES2022,
    noEmit: true, types: [], lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
  };
  const host = ts.createCompilerHost(options);
  const readFile = host.readFile;
  host.readFile = (name) => normalize(name) === file ? source : readFile(name);
  const program = ts.createProgram([file], options, host);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(diagnostics.length, 0, ts.formatDiagnostics(diagnostics, host));
});
