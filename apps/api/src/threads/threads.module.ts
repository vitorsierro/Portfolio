import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ThreadsController } from './threads.controller';
import { ThreadsService } from './threads.service';
import { ReaderTranslationService } from './reader-translation.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [ThreadsController],
  providers: [ThreadsService, ReaderTranslationService],
})
export class ThreadsModule {}
