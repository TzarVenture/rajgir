import { IsIn, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { SUPPORT_PRIORITIES, SUPPORT_TOPIC_PATTERN, type SupportPriority } from '../../../common/constants/support';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * A ticket raised from a participant's dashboard. Name, email, role and registration number are NOT accepted
 * here: the server takes them from the signed-in account, so nobody can raise a ticket in someone else's name.
 */
export class CreateMyTicketDto {
  @IsString()
  @Matches(SUPPORT_TOPIC_PATTERN, { message: 'topic must look like BIB_EXPO' })
  topic: string;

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
