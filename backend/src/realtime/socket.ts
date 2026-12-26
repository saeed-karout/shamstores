import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import { verifyToken } from '../config/auth';
import prisma from '../services/prisma';
import env from '../config/env';
import { isAllowedOrigin } from '../config/origins';
import { UserPayload } from '../types';

const SOCKET_EVENTS = {
  notification: 'notification:new',
  orderUpdated: 'order:updated',
  dataChanged: 'data:changed',
  driverLocation: 'driver:location',
  driverStatus: 'driver:status'
} as const;

type RealtimeSocket = Socket & { data: { user?: UserPayload } };

export interface RealtimeOrderPayload {
  id: string;
  orderNumber: string;
  status: string;
  isPaid: boolean;
  total: number;
  orderType: string;
  restaurantId?: string | null;
  storeId?: string | null;
  createdBy?: string | null;
  assignedDriverId?: string | null;
  deliveryProvider?: string | null;
}

export interface OrderRealtimeEventParams {
  event: string;
  title: string;
  message: string;
  order: RealtimeOrderPayload;
  actorId?: string | null;
  extraData?: Record<string, unknown>;
}

export interface RealtimeScope {
  restaurantId?: string | null;
  storeId?: string | null;
  userId?: string | null;
  createdBy?: string | null;
  driverId?: string | null;
  assignedDriverId?: string | null;
  orderId?: string | null;
}

export type RealtimeEntityAction = 'created' | 'updated' | 'deleted';

export interface RealtimeEntityEventParams {
  entity: string;
  entityId: string;
  action: RealtimeEntityAction;
  scope: RealtimeScope;
  actorId?: string | null;
  changedFields?: string[];
  extraData?: Record<string, unknown>;
}

let io: Server | null = null;

export const getRestaurantRoom = (restaurantId: string): string => `restaurant:${restaurantId}`;
export const getStoreRoom = (storeId: string): string => `store:${storeId}`;
export const getUserRoom = (userId: string): string => `user:${userId}`;
export const getDriverRoom = (driverId: string): string => `driver:${driverId}`;
export const getOrderRoom = (orderId: string): string => `order:${orderId}`;

/**
 * أصحاب النشاط وحدهم. غرفة المتجر ينضمّ إليها سائقوه وموظفوه أيضاً، وموقع
 * السائق ليس لزملائه.
 */
export const getManagersRoom = (business: {
  restaurantId?: string | null;
  storeId?: string | null;
}): string | null =>
  business.restaurantId
    ? `${getRestaurantRoom(business.restaurantId)}:managers`
    : business.storeId
    ? `${getStoreRoom(business.storeId)}:managers`
    : null;

/**
 * غرفة مشرفي المنصة.
 *
 * لم تكن موجودة: السوكِت ينضمّ لغرف المستخدم والمطعم والمتجر والسائق فقط،
 * فلا قناة تصل السوبر أدمن إطلاقاً. أي حدث يخصّ المنصة كلها — طلب ترقية،
 * تذكرة دعم — كان يحتاج تحديث الصفحة يدوياً ليُرى.
 */
export const ADMIN_ROOM = 'admins';
/** غرفة السائقين الذين يعملون لصالح منصة التوصيل نفسها. */
export const PLATFORM_DRIVERS_ROOM = 'platform:delivery-drivers';

const extractToken = (socket: Socket): string | null => {
  const authToken = typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;
  const headerToken = typeof socket.handshake.headers?.authorization === 'string'
    ? socket.handshake.headers.authorization
    : undefined;
  const queryToken = typeof socket.handshake.query?.token === 'string'
    ? socket.handshake.query.token
    : undefined;

  const rawToken = authToken || headerToken || queryToken;
  if (!rawToken) return null;

  return rawToken.startsWith('Bearer ') ? rawToken.replace('Bearer ', '') : rawToken;
};

/**
 * أصول إضافية خاصة بالسوكِت فقط (SOCKET_CORS_ORIGIN)، فوق القواعد المشتركة.
 */
const extraSocketOrigins = new Set(
  (process.env.SOCKET_CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);

/**
 * فحص أصل اتصال السوكِت بنفس قواعد CORS الخاصة بالـ HTTP.
 *
 * كانت هنا قائمة حرفية بلا النطاقات الفرعية ولا النطاقات المخصصة، فكان
 * اتصال لوحة تاجر من نطاقه يُرفض في نقل polling (مصافحته XHR تخضع لـ CORS)
 * بينما يمرّ في نقل websocket الذي لا يخضع لـ CORS في المتصفح.
 */
const checkSocketOrigin = (
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void
): void => {
  if (origin && extraSocketOrigins.has(origin)) {
    callback(null, true);
    return;
  }

  isAllowedOrigin(origin)
    .then((allowed) => callback(null, allowed))
    .catch(() => callback(null, false));
};

const addRoomIfValid = (
  rooms: Set<string>,
  identifier: string | null | undefined,
  getRoom: (id: string) => string
): void => {
  if (typeof identifier !== 'string') {
    return;
  }

  const trimmed = identifier.trim();
  if (!trimmed) {
    return;
  }

  rooms.add(getRoom(trimmed));
};

const collectScopedRooms = (scope: RealtimeScope): string[] => {
  const rooms = new Set<string>();

  addRoomIfValid(rooms, scope.restaurantId, getRestaurantRoom);
  addRoomIfValid(rooms, scope.storeId, getStoreRoom);
  addRoomIfValid(rooms, scope.userId, getUserRoom);
  addRoomIfValid(rooms, scope.createdBy, getUserRoom);
  addRoomIfValid(rooms, scope.driverId, getDriverRoom);
  addRoomIfValid(rooms, scope.assignedDriverId, getDriverRoom);
  addRoomIfValid(rooms, scope.orderId, getOrderRoom);

  return Array.from(rooms);
};

const collectTargetRooms = (order: RealtimeOrderPayload): string[] => {
  const rooms = collectScopedRooms({
    restaurantId: order.restaurantId,
    storeId: order.storeId,
    createdBy: order.createdBy,
    assignedDriverId: order.assignedDriverId,
    orderId: order.id
  });

  if (!order.assignedDriverId && order.deliveryProvider === 'platform') {
    rooms.push(PLATFORM_DRIVERS_ROOM);
  }

  return Array.from(new Set(rooms));
};

const safeAcknowledge = (
  acknowledge: ((response: { success: boolean; message?: string; error?: string }) => void) | undefined,
  response: { success: boolean; message?: string; error?: string }
): void => {
  if (typeof acknowledge === 'function') {
    acknowledge(response);
  }
};

/**
 * يحدد ما إذا كان المستخدم مخوّلاً بمتابعة طلب معيّن في الزمن الحقيقي.
 */
const canAccessOrder = async (user: UserPayload, orderId: string): Promise<boolean> => {
  try {
    if (user.role === 'super_admin') return true;

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: {
        restaurantId: true,
        storeId: true,
        createdBy: true,
        assignedDriverId: true
      }
    });

    if (!order) return false;

    if (order.createdBy && order.createdBy === user.id) return true;
    if (order.assignedDriverId && order.assignedDriverId === user.id) return true;
    if (user.restaurantId && order.restaurantId === user.restaurantId) return true;
    if (user.storeId && order.storeId === user.storeId) return true;

    return false;
  } catch (error) {
    console.error('Error checking order access for socket:', error);
    return false;
  }
};

const bindConnectionHandlers = async (socket: RealtimeSocket): Promise<void> => {
  const tokenUser = socket.data.user;
  if (!tokenUser) {
    socket.disconnect(true);
    return;
  }

  // JWT claims can outlive a driver's business assignment. Resolve the
  // current record before joining scoped rooms so old tokens cannot retain
  // access to platform-wide or business-specific order events.
  const currentUser = await prisma.user.findUnique({
    where: { id: tokenUser.id },
    select: {
      id: true,
      email: true,
      role: true,
      restaurantId: true,
      storeId: true,
      isActive: true
    }
  });

  if (!currentUser || !currentUser.isActive || currentUser.role !== tokenUser.role) {
    socket.disconnect(true);
    return;
  }

  const user: UserPayload = {
    ...tokenUser,
    id: currentUser.id,
    email: currentUser.email,
    role: currentUser.role,
    restaurantId: currentUser.restaurantId ?? undefined,
    storeId: currentUser.storeId ?? undefined
  };
  socket.data.user = user;

  socket.join(getUserRoom(user.id));

  if (user.role === 'super_admin') {
    socket.join(ADMIN_ROOM);
  }

  if (user.role === 'owner') {
    for (const business of [{ restaurantId: user.restaurantId }, { storeId: user.storeId }]) {
      const room = getManagersRoom(business);
      if (room) socket.join(room);
    }
  }

  if (user.restaurantId) {
    socket.join(getRestaurantRoom(user.restaurantId));
  }

  if (user.storeId) {
    socket.join(getStoreRoom(user.storeId));
  }

  if (user.role === 'delivery_driver') {
    socket.join(getDriverRoom(user.id));
    if (!user.restaurantId && !user.storeId) {
      socket.join(PLATFORM_DRIVERS_ROOM);
    }
  }

  socket.on('subscribe:order', async (orderId: unknown, acknowledge?: (response: { success: boolean; message?: string; error?: string }) => void) => {
    if (typeof orderId !== 'string' || orderId.trim().length === 0) {
      safeAcknowledge(acknowledge, { success: false, error: 'معرف الطلب غير صالح' });
      return;
    }

    // بدون هذا الفحص يستطيع أي مستخدم موثّق الاشتراك في غرفة أي طلب
    // ويتلقى تحديثات طلبات نشاط تجاري لا يخصه.
    const allowed = await canAccessOrder(user, orderId.trim());
    if (!allowed) {
      safeAcknowledge(acknowledge, { success: false, error: 'غير مصرح بمتابعة هذا الطلب' });
      return;
    }

    socket.join(getOrderRoom(orderId));
    safeAcknowledge(acknowledge, { success: true, message: 'تم الاشتراك في الطلب' });
  });

  socket.on('unsubscribe:order', (orderId: unknown, acknowledge?: (response: { success: boolean; message?: string; error?: string }) => void) => {
    if (typeof orderId !== 'string' || orderId.trim().length === 0) {
      safeAcknowledge(acknowledge, { success: false, error: 'معرف الطلب غير صالح' });
      return;
    }

    socket.leave(getOrderRoom(orderId));
    safeAcknowledge(acknowledge, { success: true, message: 'تم إلغاء الاشتراك من الطلب' });
  });
};

export const initializeSocket = (httpServer: HttpServer): Server => {
  if (io) {
    return io;
  }

  io = new Server(httpServer, {
    cors: {
      origin: checkSocketOrigin,
      methods: ['GET', 'POST', 'PATCH'],
      credentials: true
    }
  });

  io.use((socket, next) => {
    const token = extractToken(socket);
    if (!token) {
      next(new Error('Unauthorized'));
      return;
    }

    const user = verifyToken(token);
    if (!user) {
      next(new Error('Unauthorized'));
      return;
    }

    (socket as RealtimeSocket).data.user = user;
    next();
  });

  io.on('connection', (socket) => {
    void bindConnectionHandlers(socket as RealtimeSocket).catch((error) => {
      console.error('Error initializing realtime connection:', error);
      socket.disconnect(true);
    });
  });

  return io;
};

export const emitOrderRealtimeEvent = (params: OrderRealtimeEventParams): void => {
  if (!io) {
    return;
  }

  const timestamp = new Date().toISOString();
  const targetRooms = collectTargetRooms(params.order);

  if (targetRooms.length === 0) {
    return;
  }

  const orderEventPayload = {
    event: params.event,
    order: params.order,
    actorId: params.actorId || null,
    timestamp,
    ...params.extraData
  };

  io.to(targetRooms).emit(SOCKET_EVENTS.orderUpdated, orderEventPayload);
  io.to(targetRooms).emit(SOCKET_EVENTS.notification, {
    type: 'order',
    event: params.event,
    title: params.title,
    message: params.message,
    orderId: params.order.id,
    orderNumber: params.order.orderNumber,
    status: params.order.status,
    timestamp,
    ...params.extraData
  });
};

/** تطبيق السائق متصلٌ بالخادم في هذه اللحظة */
export const isDriverSocketConnected = (driverId: string): boolean =>
  Boolean(io?.sockets.adapter.rooms.get(getDriverRoom(driverId))?.size);

export const emitDriverEvent = (
  rooms: string[],
  kind: 'location' | 'status',
  payload: Record<string, unknown>
): void => {
  if (!io || rooms.length === 0) return;
  io.to(rooms).emit(kind === 'location' ? SOCKET_EVENTS.driverLocation : SOCKET_EVENTS.driverStatus, payload);
};

export const emitEntityRealtimeEvent = (params: RealtimeEntityEventParams): void => {
  if (!io) {
    return;
  }

  const targetRooms = collectScopedRooms(params.scope);
  if (targetRooms.length === 0) {
    return;
  }

  const timestamp = new Date().toISOString();
  io.to(targetRooms).emit(SOCKET_EVENTS.dataChanged, {
    event: `${params.entity}.${params.action}`,
    entity: params.entity,
    entityId: params.entityId,
    action: params.action,
    scope: params.scope,
    actorId: params.actorId || null,
    changedFields: params.changedFields || [],
    timestamp,
    ...params.extraData
  });
};

// ==================== إشعارات عامة ====================

export interface PlatformNotification {
  /** غرف الوجهة — استخدم ADMIN_ROOM أو getUserRoom(id) */
  rooms: string[];
  /** تصنيف الإشعار: upgrade_request، ticket، ... */
  type: string;
  event: string;
  title: string;
  message: string;
  /** مسار تفتحه الواجهة عند النقر */
  link?: string;
  entityId?: string;
  extraData?: Record<string, unknown>;
}

/**
 * يبثّ إشعاراً إلى غرف محدّدة.
 *
 * منفصل عن emitEntityRealtimeEvent عمداً: ذاك يبثّ `data:changed` لتُحدِّث
 * الواجهة بياناتها بصمت، وهذا يبثّ `notification:new` ليظهر للمستخدم.
 * خلطهما يعني إما إشعاراً لكل تغيير بيانات، أو تغييراً بلا إشعار.
 */
export const emitPlatformNotification = (params: PlatformNotification): void => {
  if (!io) return;

  const rooms = params.rooms.filter(Boolean);
  if (rooms.length === 0) return;

  io.to(rooms).emit(SOCKET_EVENTS.notification, {
    type: params.type,
    event: params.event,
    title: params.title,
    message: params.message,
    link: params.link || null,
    entityId: params.entityId || null,
    timestamp: new Date().toISOString(),
    ...params.extraData
  });
};
