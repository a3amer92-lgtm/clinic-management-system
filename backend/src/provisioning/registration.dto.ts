import { Transform, Type } from 'class-transformer';
import { IsDefined, IsString, Length, Matches, ValidateNested } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class FirstBranchDto {
  @Transform(trim) @IsString() @Matches(/^\S{1,32}$/, { message: 'branch code must be 1-32 characters without spaces' }) code!: string;
  @Transform(trim) @IsString() @Length(1, 200) name!: string;
}

export class InitialAdminDto {
  @Transform(trim) @IsString() @Matches(/^[\p{L}\p{N}._-]{3,64}$/u, { message: 'username must be 3-64 letters, digits, dot, underscore or hyphen' }) username!: string;
  @Transform(trim) @IsString() @Length(1, 200) displayName!: string;
  /** Temporary password: the administrator must change it at first sign-in. */
  @IsString() @Length(12, 128) password!: string;
}

export class RegistrationDto {
  @IsDefined() @ValidateNested() @Type(() => FirstBranchDto) branch!: FirstBranchDto;
  @IsDefined() @ValidateNested() @Type(() => InitialAdminDto) admin!: InitialAdminDto;
}
