import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { AppConfig } from '../core/config';
import { LoginDto, MemberDto, MeView, ProfileDto, RegisterDto } from './auth.dto';
import { Realtime } from '../realtime/realtime.gateway';
import { type Caller, Me, OwnerOnly, Public } from './auth.guard';
import { AuthService } from './auth.service';

@ApiTags('Auth and business')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly config: AppConfig, private readonly realtime: Realtime) {}

  private get cookie() {
    return { httpOnly: true, sameSite: 'lax' as const, secure: this.config.cookieSecure, path: '/' };
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @HttpCode(200) @Post('login')
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) response: Response) {
    const { token, expiresAt } = await this.auth.login(dto);
    response.cookie(this.config.sessionCookie, token, { ...this.cookie, expires: expiresAt });
    return { ok: true };
  }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('register')
  async register(@Body() dto: RegisterDto, @Res({ passthrough: true }) response: Response) {
    const { token, expiresAt } = await this.auth.register(dto);
    response.cookie(this.config.sessionCookie, token, { ...this.cookie, expires: expiresAt });
    return { ok: true };
  }

  @HttpCode(200) @Post('logout')
  async logout(@Me() me: Caller, @Res({ passthrough: true }) response: Response) {
    this.realtime.signedOut(await this.auth.logout(me));
    response.clearCookie(this.config.sessionCookie, this.cookie);
    return { ok: true };
  }

  @Get('me') me(@Me() me: Caller): Promise<MeView> { return this.auth.me(me); }
  @Patch('me')
  async update(@Me() me: Caller, @Body() dto: ProfileDto): Promise<MeView> {
    this.realtime.signedOut(await this.auth.updateProfile(me, dto));
    return this.auth.me(me);
  }

  @OwnerOnly() @Get('members') members(@Me() me: Caller) { return this.auth.members(me.businessId); }
  @OwnerOnly() @Post('members') addMember(@Me() me: Caller, @Body() dto: MemberDto) { return this.auth.addMember(me.businessId, dto); }
  @OwnerOnly() @Delete('members/:id')
  async removeMember(@Me() me: Caller, @Param('id', ParseUUIDPipe) id: string) {
    this.realtime.signedOut(await this.auth.removeMember(me, id));
    return this.auth.members(me.businessId);
  }
}
