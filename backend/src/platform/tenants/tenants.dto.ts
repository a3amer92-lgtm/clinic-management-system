import { IsEmail, IsIn, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export class CreateTenantDto {
  @IsString() @Matches(/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/, { message: 'slug must be lowercase letters, digits and hyphens (max 63)' }) slug!: string;
  @IsString() @Length(1, 200) name!: string;
  @IsEmail() @MaxLength(254) ownerEmail!: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{2}$/) country?: string;
  @IsOptional() @IsString() @Length(1, 64) timezone?: string;
  @IsOptional() @IsString() @Length(2, 16) locale?: string;
}

export class UpdateTenantDto {
  @IsOptional() @IsString() @Length(1, 200) name?: string;
  @IsOptional() @IsEmail() @MaxLength(254) ownerEmail?: string;
  @IsOptional() @IsString() @Matches(/^[A-Z]{2}$/) country?: string;
  @IsOptional() @IsString() @Length(1, 64) timezone?: string;
  @IsOptional() @IsString() @Length(2, 16) locale?: string;
}

export class ChangeTenantStatusDto {
  /** The only manual transitions: suspend a live tenant, or reactivate a suspended one that finished provisioning. */
  @IsIn(['suspended', 'active']) status!: 'suspended' | 'active';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
