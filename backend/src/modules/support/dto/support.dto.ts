import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { SUPPORT_PRIORITIES, SUPPORT_TOPIC_IDS, type SupportPriority } from '../../../common/constants/support';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * A ticket raised from a participant's dashboard. Name, email, role and registration number are NOT accepted
 * here: the server takes them from the signed-in account, so nobody can raise a ticket in someone else's name.
 */
export class CreateMyTicketDto {
  @IsIn(SUPPORT_TOPIC_IDS)
  topic: (typeof SUPPORT_TOPIC_IDS)[number];

  @IsOptional()
  @IsIn(SUPPORT_PRIORITIES)
  priority?: SupportPriority;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(100)
  subject: string;

  @Transform(trim)
  @IsString()
  @MinLength(10)
  @MaxLength(1500)
  message: string;
}
