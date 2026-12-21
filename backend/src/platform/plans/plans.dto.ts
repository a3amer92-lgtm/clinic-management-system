import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Length, Matches, Max, Min, ValidateNested } from 'class-validator';

export class PlanFeatureDto {
  @IsString() @Matches(/^[a-z][a-z0-9_]{1,63}$/) featureKey!: string;
  @IsOptional() @IsInt() @Min(0) limitValue?: number;
}

export class CreatePlanDto {
  @IsString() @Matches(/^[a-z0-9][a-z0-9_-]{1,63}$/) code!: string;
  @IsString() @Length(1, 200) name!: string;
  @IsIn(['month', 'year']) interval!: 'month' | 'year';
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999.99) price!: number;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) trialDays?: number;
  @IsOptional() @IsInt() @Min(1) maxUsers?: number | null;
  @IsOptional() @IsInt() @Min(1) maxBranches?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => PlanFeatureDto) features?: PlanFeatureDto[];
}

/** `code` and `interval` are immutable: existing subscriptions reference them. */
export class UpdatePlanDto {
  @IsOptional() @IsString() @Length(1, 200) name?: string;
  @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(999_999_999_999.99) price?: number;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsInt() @Min(0) @Max(365) trialDays?: number;
  @IsOptional() @IsInt() @Min(1) maxUsers?: number | null;
  @IsOptional() @IsInt() @Min(1) maxBranches?: number | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => PlanFeatureDto) features?: PlanFeatureDto[];
}
