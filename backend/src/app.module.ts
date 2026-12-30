import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { ConfigModule } from '@nestjs/config';
import { GLOBAL_GUARDS } from './common/guards/global-guards';
import { rateLimits } from './common/guards/rate-limit';
import { PrismaModule } from './prisma/prisma.module';
import { HealthModule } from './modules/health/health.module';
import { RunnersModule } from './modules/runners/runners.module';
import { VolunteersModule } from './modules/volunteers/volunteers.module';
import { InfluencersModule } from './modules/influencers/influencers.module';
import { AdminModule } from './modules/admin/admin.module';
import { StorageModule } from './modules/storage/storage.module';
import { UsersModule } from './modules/users/users.module';
import { RegistrationsModule } from './modules/registrations/registrations.module';
import { SupabaseModule } from './modules/supabase/supabase.module';
import { AuthModule } from './modules/auth/auth.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { SupportModule } from './modules/support/support.module';
import { ChatModule } from './modules/chat/chat.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { CommunitiesModule } from './modules/communities/communities.module';
import { ContentModule } from './modules/content/content.module';
import { TourismModule } from './modules/tourism/tourism.module';
import { RaceDayModule } from './modules/race-day/race-day.module';
import { SponsorsModule } from './modules/sponsors/sponsors.module';
import { FeedModule } from './modules/feed/feed.module';
import { ConnectionsModule } from './modules/connections/connections.module';
import { StatusesModule } from './modules/statuses/statuses.module';
import { BibsModule } from './modules/bibs/bibs.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    // Rate limits per signed-in person, with a higher ceiling per network (see common/guards/rate-limit.ts);
    // auth routes set stricter limits.
    ThrottlerModule.forRoot(rateLimits()),
    PrismaModule,
    NotificationsModule,
    SupabaseModule,
    HealthModule,
    StorageModule,
    UsersModule,
    AuthModule,
    RegistrationsModule,
    RunnersModule,
    PaymentsModule,
    SupportModule,
    VolunteersModule,
    InfluencersModule,
    AdminModule,
    ChatModule,
    CommunitiesModule,
    ContentModule,
    TourismModule,
    RaceDayModule,
    SponsorsModule,
    FeedModule,
    ConnectionsModule,
    StatusesModule,
    BibsModule,
  ],
  // Rate limit -> authentication (unless @Public) -> roles, for every route.
  providers: [...GLOBAL_GUARDS],
})
export class AppModule {}
