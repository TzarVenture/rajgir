import 'reflect-metadata';
import { describe, it } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getMetadataStorage } from 'class-validator';
import * as adminDto from '../src/modules/admin/dto/admin.dto';
import * as authDto from '../src/modules/auth/dto/auth.dto';
import * as chatDto from '../src/modules/chat/dto/chat.dto';
import { ResolveChatReportDto } from '../src/modules/chat/dto/chat-report.dto';
import * as communityDto from '../src/modules/communities/dto/community.dto';
import * as contentDto from '../src/modules/content/dto/content.dto';
import * as feedDto from '../src/modules/feed/dto/feed.dto';
import * as influencerDto from '../src/modules/influencers/dto/create-influencer.dto';
import * as groupOpsDto from '../src/modules/registrations/dto/group-ops.dto';
import { RegisterCorporateDto } from '../src/modules/registrations/dto/register-corporate.dto';
import { RegisterSchoolDto } from '../src/modules/registrations/dto/register-school.dto';
import { RegisterSponsorDto } from '../src/modules/registrations/dto/register-sponsor.dto';
import { RegisterTeamDto } from '../src/modules/registrations/dto/register-team.dto';
import { RegisterTourismDto } from '../src/modules/registrations/dto/register-tourism.dto';
import { RegisterVendorDto } from '../src/modules/registrations/dto/register-vendor.dto';
import * as statusDto from '../src/modules/statuses/dto/statuses.dto';
import * as runnerDto from '../src/modules/runners/dto/create-runner.dto';
import * as runnerOpsDto from '../src/modules/runners/dto/runner-ops.dto';
import { CreateMyTicketDto } from '../src/modules/support/dto/support.dto';
import * as volunteerDto from '../src/modules/volunteers/dto/create-volunteer.dto';
import * as volunteerOpsDto from '../src/modules/volunteers/dto/volunteer-ops.dto';

/**
 * Every request field that is saved to a database column must be validated to fit that column.
 * Otherwise an over-long value only fails inside PostgreSQL and the user gets an unhelpful error.
 *
 * For each DTO we list the tables it writes to. A string property whose name matches a column of
 * one of those tables must carry @MaxLength no larger than the column (VarChar), or at least some
 * @MaxLength (Text), so request bodies stay bounded.
 */
type Ctor = new (...args: never[]) => unknown;
interface Target {
  dto: Ctor;
  models: string[];
  /** DTO property -> column field name, where they differ. */
  alias?: Record<string, string>;
}

const TARGETS: Target[] = [
  { dto: authDto.SignupDto, models: ['User'], alias: { mobile: 'phone' } },
  { dto: authDto.AdminSetupDto, models: ['User'], alias: { mobile: 'phone' } },
  { dto: runnerDto.SignupAccountDto, models: ['User'], alias: { mobile: 'phone' } },
  { dto: adminDto.CreateAdminUserDto, models: ['User', 'SuperAdminProfile', 'AdminProfile'] },
  { dto: adminDto.UpdateAdminUserDto, models: ['User'] },
  { dto: adminDto.UpdateAdminPermissionsDto, models: ['AdminProfile'] },
  { dto: adminDto.UpsertEventCategoryDto, models: ['EventCategoryConfig'] },
  { dto: adminDto.CreatePaymentDto, models: ['PaymentTransaction'] },
  { dto: adminDto.CreateMediaDto, models: ['MediaAsset'] },
  { dto: adminDto.UpsertCmsBlockDto, models: ['CmsBlock'] },
  { dto: adminDto.CreateNotificationDto, models: ['NotificationCampaign'] },
  { dto: adminDto.CreateSupportTicketDto, models: ['SupportTicket'] },
  { dto: adminDto.UpdateSupportTicketDto, models: ['SupportTicket'] },
  { dto: adminDto.UpsertSettingDto, models: ['PlatformSetting'] },
  { dto: adminDto.DecisionDto, models: ['RunnerLateAppeal'] },
  { dto: CreateMyTicketDto, models: ['SupportTicket'] },
  { dto: chatDto.ReportChatDto, models: ['ChatReport'] },
  { dto: ResolveChatReportDto, models: ['ChatReport'] },
  { dto: communityDto.CreateCommunityDto, models: ['Community'] },
  { dto: communityDto.UpdateCommunityDto, models: ['Community'] },
  { dto: communityDto.CommunityGroundDto, models: ['CommunityGround'] },
  { dto: communityDto.JoinRequestDto, models: ['CommunityJoinRequest'] },
  { dto: communityDto.LimitAppealDto, models: ['Community'], alias: { reason: 'limitAppealReason' } },
  { dto: communityDto.ModerateCommunityDto, models: ['Community'], alias: { reason: 'frozenReason' } },
  { dto: contentDto.CreateAlbumDto, models: ['MediaAlbum'] },
  { dto: contentDto.UpdateAlbumDto, models: ['MediaAlbum'] },
  { dto: contentDto.UpdateItemDto, models: ['MediaItem'] },
  { dto: contentDto.CreateVideoLinkDto, models: ['MediaItem'] },
  { dto: contentDto.UploadMetaDto, models: ['MediaItem'] },
  { dto: contentDto.CreatePressReleaseDto, models: ['PressRelease'] },
  { dto: contentDto.UpdatePressReleaseDto, models: ['PressRelease'] },
  { dto: contentDto.ResultImportRowDto, models: ['RaceResult'] },
  { dto: contentDto.ResultEntryDto, models: ['RaceResult'] },
  { dto: contentDto.ResultReleaseDto, models: ['ResultRelease'] },
  { dto: statusDto.CreateStatusDto, models: ['RunnerStatus'] },
  { dto: statusDto.UpdateStatusDto, models: ['RunnerStatus'] },
  { dto: statusDto.ReportStatusDto, models: ['RunnerStatusReport'] },
  { dto: runnerDto.CreateRunnerDto, models: ['RunnerRegistration', 'RunnerDraft'] },
  { dto: runnerDto.ChooseRaceDto, models: ['RunnerRegistration'] },
  { dto: runnerDto.CreateRunnerAppealDto, models: ['RunnerLateAppeal'] },
  { dto: runnerOpsDto.UpdateRunnerProfileDto, models: ['RunnerRegistration', 'RunnerDraft'] },
  { dto: runnerOpsDto.UpdateMedicalDto, models: ['RunnerRegistration', 'RunnerDraft'] },
  { dto: runnerOpsDto.UpsertResultDto, models: ['RaceResult'] },
  { dto: groupOpsDto.AddManagedRunnerDto, models: ['User', 'RunnerRegistration'], alias: { mobile: 'phone' } },
  { dto: groupOpsDto.UpdateManagedRunnerDto, models: ['User', 'RunnerRegistration'], alias: { mobile: 'phone' } },
  { dto: groupOpsDto.SubmitQuotaAppealDto, models: ['TeamProfile', 'CorporateProfile', 'SchoolProfile'], alias: { reason: 'appealReason' } },
  { dto: groupOpsDto.UpdateGroupProfileDto, models: ['TeamProfile', 'CorporateProfile', 'SchoolProfile'] },
  { dto: groupOpsDto.UpdatePartnerProfileDto, models: ['SponsorProfile', 'VendorProfile', 'TourismProfile'] },
  { dto: RegisterTeamDto, models: ['TeamProfile'] },
  { dto: RegisterCorporateDto, models: ['CorporateProfile'] },
  { dto: RegisterSchoolDto, models: ['SchoolProfile'] },
  { dto: RegisterSponsorDto, models: ['SponsorProfile'] },
  { dto: RegisterVendorDto, models: ['VendorProfile'] },
  { dto: RegisterTourismDto, models: ['TourismProfile'] },
  { dto: volunteerDto.CreateVolunteerDto, models: ['Volunteer'] },
  { dto: volunteerOpsDto.CreateIncidentDto, models: ['Incident'] },
  { dto: volunteerOpsDto.UpdateIncidentDto, models: ['Incident'] },
  { dto: volunteerOpsDto.AssignVolunteerDto, models: ['Volunteer'] },
  { dto: influencerDto.CreateInfluencerDto, models: ['Influencer'] },
  { dto: influencerDto.AdminUpdateInfluencerDto, models: ['Influencer'] },
  { dto: influencerDto.ReviewInfluencerDto, models: ['Influencer'], alias: { reason: 'statusReason' } },
  { dto: influencerDto.ReferralRequestDto, models: ['Influencer'], alias: { note: 'referralNote' } },
  { dto: influencerDto.CreateReferralLinkDto, models: ['ReferralLink'] },
  { dto: influencerDto.UpdateReferralLinkDto, models: ['ReferralLink'] },
  { dto: feedDto.CreatePostDto, models: ['FeedPost'] },
  { dto: feedDto.UpdatePostDto, models: ['FeedPost'] },
  { dto: feedDto.CreateCommentDto, models: ['FeedComment'] },
  { dto: feedDto.ReportPostDto, models: ['FeedReport'] },
];

/** model -> field -> max length (VarChar n) or Infinity (Text). */
function readColumns(): Map<string, Map<string, number>> {
  const schema = readFileSync(join(__dirname, '..', '..', 'prisma', 'schema.prisma'), 'utf8');
  const models = new Map<string, Map<string, number>>();
  let current: Map<string, number> | null = null;
  for (const line of schema.split(/\r?\n/)) {
    const head = line.match(/^model (\w+) \{/);
    if (head) {
      current = new Map();
      models.set(head[1], current);
      continue;
    }
    if (line.startsWith('}')) current = null;
    if (!current) continue;
    const field = line.match(/^\s+(\w+)\s+String\??\s.*?@db\.(VarChar\((\d+)\)|Text)/);
    if (field) current.set(field[1], field[3] ? Number(field[3]) : Infinity);
  }
  return models;
}

/** Walks the class and its parents: property -> { isString, maxLength }. */
function stringRules(dto: Ctor): Map<string, { isString: boolean; max: number | null }> {
  const rules = new Map<string, { isString: boolean; max: number | null }>();
  const metas = getMetadataStorage().getTargetValidationMetadatas(dto, '', true, false);
  for (const meta of metas) {
    const rule = rules.get(meta.propertyName) ?? { isString: false, max: null };
    const name = (meta as { name?: string }).name;
    if (name === 'isString' || name === 'isEmail' || name === 'isUrl') rule.isString = true;
    if (name === 'maxLength') rule.max = Number(meta.constraints?.[0]);
    // @Length(min, max) bounds the value too.
    if (name === 'isLength' && meta.constraints?.[1] !== undefined) rule.max = Number(meta.constraints[1]);
    rules.set(meta.propertyName, rule);
  }
  return rules;
}

describe('request limits fit the database columns', () => {
  const columns = readColumns();

  it('knows every model it refers to', () => {
    for (const target of TARGETS) {
      for (const model of target.models) assert.ok(columns.has(model), `unknown model ${model} for ${target.dto.name}`);
    }
  });

  it('every saved string field has a MaxLength that fits its column', () => {
    const problems: string[] = [];
    for (const target of TARGETS) {
      for (const [prop, rule] of stringRules(target.dto)) {
        if (!rule.isString) continue;
        const field = target.alias?.[prop] ?? prop;
        const limits = target.models
          .map((m) => columns.get(m)?.get(field))
          .filter((n): n is number => n !== undefined);
        if (limits.length === 0) continue;
        const column = Math.min(...limits);
        if (rule.max === null) problems.push(`${target.dto.name}.${prop}: no @MaxLength (column ${column === Infinity ? 'Text' : column})`);
        else if (rule.max > column) problems.push(`${target.dto.name}.${prop}: @MaxLength(${rule.max}) > column ${column}`);
      }
    }
    assert.deepEqual(problems, []);
  });
});
