import { Body, Controller, Module, Post, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, IsString, IsUrl, Matches, MaxLength, MinLength, ValidateNested } from 'class-validator';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PrismaModule } from '../prisma/prisma.module';
import { NewsService } from './news.service';
import { ReaderTranslationService } from '../threads/reader-translation.service';
import type { ReaderTargetLanguage } from '../threads/reader-translation.service';

export class ImportNewsDto {
  @IsString()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  sourceUrl!: string;
}

export class NewsTranslationPostDto {
  @IsString()
  @MinLength(1)
  @MaxLength(28000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30000)
  originalText?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @Matches(/^https:\/\/pbs\.twimg\.com\//i, { each: true })
  mediaUrls?: string[];
}

export class TranslateNewsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => NewsTranslationPostDto)
  posts!: NewsTranslationPostDto[];

  @IsString()
  @Matches(/^(PT|ES|EN)$/)
  targetLang!: ReaderTargetLanguage;
}

@Controller('admin/news')
@UseGuards(JwtAuthGuard)
export class NewsController {
  constructor(private readonly news: NewsService, private readonly translator: ReaderTranslationService) {}

  @Post('import')
  importArticle(@Body() body: ImportNewsDto) {
    return this.news.importArticle(body.sourceUrl);
  }

  @Post('translate')
  translate(@Body() body: TranslateNewsDto) {
    return this.translator.translate(body.posts, body.targetLang);
  }
}

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [NewsController],
  providers: [NewsService, ReaderTranslationService],
})
export class NewsModule {}
