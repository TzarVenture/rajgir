import { Global, Module } from '@nestjs/common';
import { BibsController } from './bibs.controller';
import { BibsService } from './bibs.service';

/** Global so runner registration, payments, and admin modules share one single BibsService. */
@Global()
@Module({
  controllers: [BibsController],
  providers: [BibsService],
  exports: [BibsService],
})
export class BibsModule {}
