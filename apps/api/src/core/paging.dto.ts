import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PageQuery {
  /** Search text */
  @IsOptional() @IsString() @MaxLength(80) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page: number = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize: number = 25;
}

export interface Page<T> { items: T[]; total: number; page: number; pageSize: number }
export const slice = (query: PageQuery) => ({ skip: (query.page - 1) * query.pageSize, take: query.pageSize });
