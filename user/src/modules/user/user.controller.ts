import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';

import { Authenticated, Roles } from '../../common/decorators/access.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../../common/enums/role.enum';
import { RolesGuard } from '../../common/guards/roles.guard';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { CreateProfileDto } from './dto/create-profile.dto';
import { PublicUsersQueryDto } from './dto/public-users-query.dto';
import { UpdateNameDto } from './dto/update-name.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { UserService } from './user.service';

/**
 * Hồ sơ và danh bạ người dùng. Nhóm `internal/*` dành cho các service khác tra cứu; các route
 * còn lại do người dùng đã đăng nhập gọi qua Gateway.
 */
@Controller('api/user')
@UseGuards(RolesGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post('internal/create-profile')
  @Roles(Role.ADMIN)
  createProfile(@Body() dto: CreateProfileDto) {
    return this.userService.createProfile(dto);
  }

  /**
   * Auth, Chat và Todo còn dùng route tương thích này. Chỉ trả dữ liệu danh bạ công khai;
   * profile đầy đủ phải đi qua route admin có chữ ký.
   */
  @Get('internal/:id')
  getInternalUser(@Param('id') id: string) {
    return this.userService.getPublicUserById(id);
  }

  @Post('internal/public-batch')
  @HttpCode(HttpStatus.OK)
  getPublicUsers(@Body() query: PublicUsersQueryDto) {
    return this.userService.getPublicUsers(query.ids);
  }

  @Post('internal/directory-batch')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  getDirectoryUsers(
    @Body() query: PublicUsersQueryDto,
    @CurrentUser() viewer: AuthenticatedUser,
  ) {
    return this.userService.getDirectoryUsers(query.ids, viewer);
  }

  @Get('internal/admin/:id')
  @Roles(Role.ADMIN)
  getInternalUserForAdmin(@Param('id') id: string) {
    return this.userService.getUserById(id);
  }

  @Patch('internal/:id/role')
  @Roles(Role.ADMIN)
  updateInternalRole(@Param('id') id: string, @Body() dto: UpdateRoleDto) {
    return this.userService.updateRole(id, dto);
  }

  @Get('me')
  @Authenticated()
  getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.userService.getMyProfile(user._id);
  }

  @Get('user/all')
  @Authenticated()
  getAllUsers(@CurrentUser() user: AuthenticatedUser) {
    return this.userService.getAllUsers(user);
  }

  @Get('user/:id')
  @Authenticated()
  getUser(@Param('id') id: string) {
    return this.userService.getPublicUserById(id);
  }

  @Post('update/user')
  @HttpCode(HttpStatus.OK)
  @Authenticated()
  updateName(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateNameDto,
  ) {
    return this.userService.updateName(user._id, dto);
  }
}
