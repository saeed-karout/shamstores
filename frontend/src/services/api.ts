// services/api.ts

import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosError } from 'axios';
import { ApiResponse } from './types';
import toast from 'react-hot-toast';
import { getCurrentSubdomain, isMainDomain } from '../utils/subdomain';

// ==================== تحديد رابط الـ API ====================
// أولوية VITE_API_URL. عند غيابها:
//   - في التطوير: خادم محلي على 5000
//   - في الإنتاج: نفس الأصل (/api) — يعمل مباشرة مع النشر بتطبيق واحد
//     وعلى النطاقات المخصصة بلا أي إعداد إضافي.
const resolveApiUrl = (): string => {
  const configured = import.meta.env.VITE_API_URL as string | undefined;
  if (configured && configured.trim()) return configured.trim().replace(/\/+$/, '');

  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    const isLocal = host === 'localhost' || host === '127.0.0.1' || host.endsWith('.localhost');
    if (isLocal) return 'http://localhost:5000/api';
  }

  return '/api';
};

const API_URL = resolveApiUrl();

// ==================== Re-export subdomain utilities ====================
export { getCurrentSubdomain, isMainDomain };

// ==================== دالة مساعدة بسيطة (تعيد الرابط نفسه دائماً) ====================
export const getApiBaseUrl = (): string => {
  return API_URL;
};

/**
 * كتاباتٌ لا تمسّ بيانات الحساب: أصنافٌ وطلباتٌ وإشعارات وما شابهها.
 *
 * **قائمة سماح:** كل كتابةٍ سواها (متجرٌ جديد، خطّة، فريق، إعدادات…) تُعدّ
 * تغييراً في الحساب، فتُطرح نسخته المحفوظة ويُسأل الخادم قبل رسم الصفحة
 * التالية. فمسارٌ يُضاف غداً يكون أبطأ بلحظة لا خاطئاً.
 */
const ACCOUNT_NEUTRAL_WRITES =
  /^\/(?:store\/(?:products|categories|orders|inventory|public)|menu|orders|notifications|upload|customers|public|comments|coupons|inventory|pos|cod|colors|tables|ai|pricing|loyalty|reservations|support|marketing|advertisements)(?:[/?]|$)/;

let accountChangedAt = 0;
/** آخر لحظةٍ كُتب فيها ما قد يغيّر المستخدم أو متجره أو خطّته */
export const getAccountChangedAt = (): number => accountChangedAt;

class ApiService {
  private api: AxiosInstance;
  private isRefreshing = false;
  private failedQueue: any[] = [];
  private pendingRequests: Map<string, Promise<any>> = new Map();

  private publicPaths = [
    '/auth/login',
    '/auth/register',
    '/auth/register-store',
    '/menu/public',
    '/menu/share',
    '/tables/',
    '/orders/track',
    '/delivery/login',
    '/public',      // للمسار العام
    '/store/public',
  ];

  private protectedPaths = [
    '/orders/my-orders',
    '/orders/stats',
    '/orders/today',
    '/store/orders',
    '/store/inventory',
    '/store/products',
    '/public/categories',
    '/public/menu-items',
  ];

  private silentErrorPaths = [
    '/plans/current/me',
    '/restaurants/profile',
    '/store/profile',
    '/orders/stats',
    '/menu/items',
    '/store/inventory/stats',
    // قسمٌ مقيَّدٌ بالخطة: 403 هنا حالةٌ متوقّعة تُعرض بلوحةِ ترقية،
    // لا خطأٌ يُصرخ به في وجه من لم يشترك بعد
    '/analytics/visits',
    // الكاشير يعرض أخطاء البيع بنفسه — وطابور «دون اتصال» يعيد المحاولة
    // في الخلفية، ففقاعة «خطأ في الاتصال» مع كل محاولة ضجيجٌ لا معلومة
    // (يطابق `/pos/sales/…` أيضاً، وشاشة المرتجع تعرض خطأها بنفسها)
    '/pos/sale',
    // دون اتصال تُعرض أصناف الجهاز المحفوظة — فقاعة خطأٍ مع كل حرفٍ بحث ضجيج
    '/pos/products',
    // المساعد الذكي يعرض الحصّة والترقية بنفسه — 403 للخطة المجانية حالةٌ
    // متوقّعة لا خطأ، ولا يجوز أن تُعيد التاجر إلى الرئيسية وسط المراجعة
    '/ai/',
    // تسوية التحصيل مقيّدة بالخطة: بطاقتها في تفاصيل الطلب تختفي بصمت عند
    // 403، وشاشتها تعرض الترقية والأخطاء بنفسها
    '/cod/',
  ];

  constructor() {
    this.api = axios.create({
      baseURL: API_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // ✅ Interceptor للطلبات – إضافة X-Subdomain header والتوكن
    this.api.interceptors.request.use(
      (config: InternalAxiosRequestConfig) => {
        // ==================== إضافة X-Subdomain header ====================
        const currentSubdomain = getCurrentSubdomain();
        const isMain = isMainDomain();
        
        if (currentSubdomain && !isMain) {
          config.headers['X-Subdomain'] = currentSubdomain;
          console.log('🌐 Added X-Subdomain header:', currentSubdomain);
        }

        // ==================== إضافة التوكن للمسارات المحمية ====================
        const isAuthEndpoint = config.url?.includes('/auth/login') || 
                               config.url?.includes('/auth/register') ||
                               config.url?.includes('/auth/register-store');
        
        const isPublicEndpoint = config.url?.startsWith('/public');
        
        if (isAuthEndpoint || isPublicEndpoint) {
          console.log('🔑 Auth/Public endpoint, skipping token addition');
          return config;
        }
        
        const token = localStorage.getItem('token');
        
        const isPublicPath = this.publicPaths.some(path => 
          config.url?.startsWith(path) && !this.protectedPaths.some(p => config.url?.startsWith(p))
        );

        if (token && !isPublicPath && !isAuthEndpoint && !isPublicEndpoint) {
          config.headers.Authorization = `Bearer ${token}`;
          console.log('✅ Token added to request headers');
        }
        
        return config;
      },
      (error) => Promise.reject(error)
    );

    // Interceptor للردود
    this.api.interceptors.response.use(
      (response) => {
        console.log('✅ Response received:', response.config.url);
        const method = (response.config.method || 'get').toLowerCase();
        if (method !== 'get' && !ACCOUNT_NEUTRAL_WRITES.test(response.config.url || '')) {
          accountChangedAt = Date.now();
        }
        return response;
      },
      (error: AxiosError<ApiResponse>) => {
        const originalRequest = error.config as any;
        
        console.log('❌ Response error:', {
          url: originalRequest?.url,
          status: error.response?.status,
          data: error.response?.data
        });
        
        const isPublicPath = this.publicPaths.some(path => 
          originalRequest?.url?.startsWith(path) && !this.protectedPaths.some(p => originalRequest?.url?.startsWith(p))
        );

        const isSilentPath = this.silentErrorPaths.some(path => 
          originalRequest?.url?.includes(path)
        );

        if (isSilentPath) {
          return Promise.reject(error);
        }

        if (isPublicPath) {
          return Promise.reject(error);
        }

        if (error.response?.status === 403) {
          const errorMessage = error.response?.data?.error || 'لا تملك صلاحية الوصول';
          // المعرّف = النصّ: طلباتٌ متوازية تُرفض للسبب نفسه كانت تكدّس
          // الرسالة ذاتها مرّاتٍ فوق بعضها (شاشة الكاشير: ثلاث)
          toast.error(errorMessage, { id: errorMessage });
          
          if (originalRequest?.url?.includes('/store/') && !localStorage.getItem('user')?.includes('storeId')) {
            window.location.href = '/dashboard';
          }
          if (originalRequest?.url?.includes('/menu') && !localStorage.getItem('user')?.includes('restaurantId')) {
            window.location.href = '/dashboard';
          }
          return Promise.reject(error);
        }

        const isLoginPage = window.location.pathname === '/login' || 
                           window.location.pathname === '/user/login' ||
                           window.location.pathname === '/delivery/login';
        const isPublicPage = window.location.pathname === '/' ||
                            (window.location.pathname.length > 1 && !window.location.pathname.startsWith('/user/') &&
                            !window.location.pathname.startsWith('/dashboard') &&
                            !window.location.pathname.startsWith('/admin') &&
                            !window.location.pathname.startsWith('/login') &&
                            !window.location.pathname.startsWith('/register') &&
                            !window.location.pathname.startsWith('/delivery/'));
        
        if (error.response?.status === 401 && !originalRequest._retry && !isLoginPage && !isPublicPage) {
          if (this.isRefreshing) {
            return new Promise((resolve) => {
              this.failedQueue.push({ resolve, reject: () => resolve(originalRequest) });
            }).then(() => {
              return this.api(originalRequest);
            });
          }

          originalRequest._retry = true;
          this.isRefreshing = true;

          return new Promise((resolve, reject) => {
            localStorage.removeItem('token');
            localStorage.removeItem('user');
            
            const userStr = localStorage.getItem('user');
            if (userStr) {
              try {
                const user = JSON.parse(userStr);
                if (user.role === 'delivery_driver') {
                  window.location.href = '/delivery/login';
                } else if (user.role === 'super_admin') {
                  window.location.href = '/login';
                } else if (user.role === 'owner') {
                  window.location.href = '/login';
                } else {
                  window.location.href = '/user/login';
                }
              } catch {
                window.location.href = '/user/login';
              }
            } else {
              if (window.location.pathname.includes('/driver/')) {
                window.location.href = '/delivery/login';
              } else if (window.location.pathname.includes('/admin/')) {
                window.location.href = '/login';
              } else {
                window.location.href = '/user/login';
              }
            }
            
            toast.error('انتهت الجلسة، يرجى تسجيل الدخول مرة أخرى');
            
            this.isRefreshing = false;
            reject(error);
          });
        }
        
        // 410 = المورد كان موجوداً وأُوقف. الصفحة تعرض الحالة بنفسها
        // بشرح كامل، فرسالة حمراء عائمة فوقها تكرارٌ يوحي بعطل لا بحالة.
        const handledByPage = error.response?.status === 410;

        if (
          error.response?.data?.error &&
          !isSilentPath &&
          !handledByPage &&
          error.response.status !== 401 &&
          error.response.status !== 404
        ) {
          toast.error(error.response.data.error, { id: error.response.data.error });
        } else if (!handledByPage && error.response?.status !== 401 && !isSilentPath && !isPublicPath && error.response?.status !== 403 && error.response?.status !== 404) {
          toast.error('حدث خطأ في الاتصال بالخادم', { id: 'network-error' });
        }
        
        return Promise.reject(error);
      }
    );
  }

  // ==================== الوصول إلى نسخة axios ====================
  /**
   * للحالات التي تحتاج غلاف الرد كاملاً (success / error / data)
   * بدل قيمة data المستخرجة فقط.
   */
  get client(): AxiosInstance {
    return this.api;
  }

  // ==================== دوال عامة ====================
  async get<T>(url: string, params?: any): Promise<T> {
    const requestKey = `${url}-${JSON.stringify(params)}`;
    if (this.pendingRequests.has(requestKey)) {
      console.log('🔍 Using pending request for:', url);
      return this.pendingRequests.get(requestKey) as Promise<T>;
    }

    const requestPromise = (async () => {
      try {
        console.log('📤 GET request:', url, params);
        const response = await this.api.get<ApiResponse<T>>(url, { params });
        console.log('📥 GET response:', response.data);
        return response.data.data as T;
      } finally {
        setTimeout(() => this.pendingRequests.delete(requestKey), 100);
      }
    })();

    this.pendingRequests.set(requestKey, requestPromise);
    return requestPromise;
  }

  async post<T>(url: string, data?: any): Promise<T> {
    try {
      console.log('📤 POST request:', url, data);
      const response = await this.api.post<ApiResponse<T>>(url, data);
      console.log('📥 POST response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ POST error:', error);
      throw error;
    }
  }

  async put<T>(url: string, data?: any): Promise<T> {
    try {
      console.log('📤 PUT request:', url, data);
      const response = await this.api.put<ApiResponse<T>>(url, data);
      console.log('📥 PUT response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ PUT error:', error);
      throw error;
    }
  }

  async patch<T>(url: string, data?: any): Promise<T> {
    try {
      console.log('📤 PATCH request:', url, data);
      const response = await this.api.patch<ApiResponse<T>>(url, data);
      console.log('📥 PATCH response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ PATCH error:', error);
      throw error;
    }
  }

  async delete<T>(url: string): Promise<T> {
    try {
      console.log('📤 DELETE request:', url);
      const response = await this.api.delete<ApiResponse<T>>(url);
      console.log('📥 DELETE response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ DELETE error:', error);
      throw error;
    }
  }

  async getWithParams<T>(url: string, params?: any): Promise<T> {
    try {
      console.log('📤 GET with params:', url, params);
      const queryString = params ? '?' + new URLSearchParams(params).toString() : '';
      const response = await this.api.get<ApiResponse<T>>(url + queryString);
      console.log('📥 GET with params response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ GET with params error:', error);
      throw error;
    }
  }

  /**
   * ينزّل ملفّاً من مسارٍ محروس.
   *
   * **لماذا طريقةٌ خاصّة:** `get` يفكّ الغلاف عن `response.data.data`
   * ويمرّر وسيطه الثاني كمعاملات استعلام — فلا سبيل لطلب `blob` ولا
   * لتفادي الفكّ. والرابط المباشر في `<a href>` لا يحمل ترويسة المصادقة،
   * فيرتدّ بـ401 أو — أسوأ — يُنزّل ملفّاً محتواه رسالة الخطأ.
   */
  async downloadBlob(url: string): Promise<Blob> {
    const response = await this.api.get(url, { responseType: 'blob' });
    return response.data as Blob;
  }

  /**
   * يرسل جسماً خامّاً بنوعٍ محدَّد — لاستيراد CSV.
   *
   * `post` يرسل JSON دائماً، وتغليف ملفٍّ بميغابايت في سلسلة JSON يهرّب
   * علامات التنصيص مرّتين ويتجاوز حدّ الجسم العامّ على الخادم.
   */
  async postRaw<T>(url: string, body: string, contentType: string): Promise<T> {
    const response = await this.api.post<ApiResponse<T>>(url, body, {
      headers: { 'Content-Type': contentType }
    });
    return response.data.data as T;
  }

  async upload<T>(url: string, file: File, type: string = 'general'): Promise<T> {
    try {
      console.log('📤 Upload request:', url, type);
      const formData = new FormData();
      formData.append('image', file);
      formData.append('type', type);

      const response = await this.api.post<ApiResponse<T>>(url, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      
      console.log('📥 Upload response:', response.data);
      return response.data.data as T;
    } catch (error) {
      console.error('❌ Upload error:', error);
      throw error;
    }
  }

  // في ApiService class
getApiBaseUrl(): string {
  return API_URL;
}

 async getPublicBusiness(identifier?: string): Promise<any> {
  // استخدام المعرف الممرر، أو استخراج الـ subdomain من الـ URL
  const id = identifier || getCurrentSubdomain();
  
  // التحقق: إذا لم يتم العثور على معرف، لا ترسل الطلب وأعد خطأ مفهوم
  if (!id) {
    console.warn('⚠️ Cannot fetch public business: No identifier or subdomain found.');
    return Promise.reject(new Error('No business identifier found.'));
  }
  
  console.log('🌐 Fetching public business for identifier:', id);
  // أرسل الطلب إلى المسار الصحيح فقط
  const response = await this.get(`/public/${id}`);
  return response;
}
  
  // ==================== دوال المصادقة ====================
  async login(email: string, password: string): Promise<any> {
    return this.post('/auth/login', { email, password });
  }
  async userLogin(email: string, password: string): Promise<any> {
    return this.post('/auth/user/login', { email, password });
  }
  async deliveryLogin(email: string, password: string): Promise<any> {
    return this.post('/auth/delivery/login', { email, password });
  }
  async registerRestaurant(data: any): Promise<any> {
    return this.post('/auth/register', data);
  }
  async registerStore(data: any): Promise<any> {
    return this.post('/auth/register-store', data);
  }
  async registerUser(data: any): Promise<any> {
    return this.post('/auth/user/register', data);
  }
  async getMe(): Promise<any> {
    return this.get('/auth/me');
  }

  // ==================== دوال المطعم ====================
  async getRestaurantProfile(): Promise<any> {
    return this.get('/restaurants/profile');
  }
  async updateRestaurantProfile(data: any): Promise<any> {
    return this.put('/restaurants/profile', data);
  }
  async getMenuItems(): Promise<any[]> {
    return this.get('/menu/items');
  }
  async addMenuItem(data: any): Promise<any> {
    return this.post('/menu/items', data);
  }
  async updateMenuItem(id: string, data: any): Promise<any> {
    return this.put(`/menu/items/${id}`, data);
  }
  async deleteMenuItem(id: string): Promise<any> {
    return this.delete(`/menu/items/${id}`);
  }
  async getTables(): Promise<any[]> {
    return this.get('/tables');
  }
  async addTable(data: any): Promise<any> {
    return this.post('/tables', data);
  }
  async updateTable(id: string, data: any): Promise<any> {
    return this.put(`/tables/${id}`, data);
  }
  async deleteTable(id: string): Promise<any> {
    return this.delete(`/tables/${id}`);
  }

  // ==================== دوال المتجر ====================
  async getStoreProfile(): Promise<any> {
    return this.get('/store/profile');
  }
  async updateStoreProfile(data: any): Promise<any> {
    return this.put('/store/profile', data);
  }
  async createStoreBranch(data: any): Promise<any> {
    return this.post('/store/branches', data);
  }
  async getStoreProducts(): Promise<any[]> {
    return this.get('/store/products');
  }
  async addStoreProduct(data: any): Promise<any> {
    return this.post('/store/products', data);
  }
  async updateStoreProduct(id: string, data: any): Promise<any> {
    return this.put(`/store/products/${id}`, data);
  }
  async deleteStoreProduct(id: string): Promise<any> {
    return this.delete(`/store/products/${id}`);
  }
  async getInventoryStats(): Promise<any> {
    return this.get('/store/inventory/stats');
  }
  async updateInventory(productId: string, quantity: number): Promise<any> {
    return this.patch(`/store/inventory/${productId}`, { quantity });
  }

  // ==================== دوال الصفحات العامة (Subdomain) ====================
  // ✅ تم تصحيح هذه الدوال
  async getPublicCategories(): Promise<any[]> {
    const business = await this.getPublicBusiness();
    return business.categories || [];
  }
  async getPublicMenuItems(): Promise<any[]> {
    const business = await this.getPublicBusiness();
    return business.menuItems || [];
  }
  async getPublicProducts(): Promise<any[]> {
    const business = await this.getPublicBusiness();
    return business.products || [];
  }
  async getPublicTable(tableId: string): Promise<any> {
    return this.get(`/public/table/${tableId}`);
  }
  async getPublicMenuItem(itemId: string): Promise<any> {
    return this.get(`/public/menu-item/${itemId}`);
  }
  async getPublicProduct(productId: string): Promise<any> {
    return this.get(`/public/product/${productId}`);
  }

  // ==================== دوال الطلبات المشتركة ====================
  async getMyOrders(): Promise<any[]> {
    return this.get('/orders/my-orders');
  }
  async createOrder(orderData: any): Promise<any> {
    return this.post('/orders', orderData);
  }
  async getBusinessOrders(params?: any): Promise<any[]> {
    return this.get('/orders', params);
  }
  async updateOrderStatus(orderId: string, status: string): Promise<any> {
    return this.patch(`/orders/${orderId}/status`, { status });
  }
  async getTodayOrders(): Promise<any> {
    return this.get('/orders/today');
  }
  async getOrderStats(period?: string): Promise<any> {
    return this.get('/orders/stats', { period });
  }
  async getOrderDetails(orderId: string): Promise<any> {
    return this.get(`/orders/${orderId}`);
  }

  // ==================== دوال التوصيل ====================
  async getDeliveryOrders(): Promise<any[]> {
    return this.get('/delivery/orders');
  }
  async getDeliveryStats(): Promise<any> {
    return this.get('/delivery/stats');
  }
  async getDrivers(): Promise<any[]> {
    return this.get('/delivery/drivers');
  }
  async createDriver(driverData: any): Promise<any> {
    return this.post('/delivery/drivers', driverData);
  }
  async updateDriverStatus(driverId: string, isActive: boolean): Promise<any> {
    return this.patch(`/delivery/drivers/${driverId}/status`, { isActive });
  }
  async deleteDriver(driverId: string): Promise<any> {
    return this.delete(`/delivery/drivers/${driverId}`);
  }
  async assignDriverToOrder(orderId: string, driverId: string): Promise<any> {
    return this.post(`/delivery/orders/${orderId}/assign`, { driverId });
  }
  async updateDeliveryOrderStatus(orderId: string, status: string): Promise<any> {
    return this.patch(`/delivery/orders/${orderId}/status`, { status });
  }
  async getDriverOrders(): Promise<any[]> {
    return this.get('/delivery/driver/orders');
  }
  async updateDriverLocation(location: { lat: number; lng: number }): Promise<any> {
    return this.post('/delivery/driver/location', location);
  }
  async getDriverLocation(driverId: string): Promise<any> {
    return this.get(`/delivery/driver/${driverId}/location`);
  }
  async getOrderWithLocation(orderId: string): Promise<any> {
    return this.get(`/delivery/orders/${orderId}/location`);
  }
  async acceptDeliveryOrder(orderId: string): Promise<any> {
    return this.post(`/delivery/orders/${orderId}/accept`, {});
  }
  async rejectDeliveryOrder(orderId: string): Promise<any> {
    return this.post(`/delivery/orders/${orderId}/reject`, {});
  }

  // ==================== دوال الخطط والكوبونات ====================
  async getPlans(): Promise<any[]> {
    return this.get('/plans');
  }
  async getCurrentPlan(): Promise<any> {
    return this.get('/plans/current');
  }
  async requestUpgrade(planId: string): Promise<any> {
    return this.post('/plans/upgrade/request', { planId });
  }
  async getCoupons(): Promise<any[]> {
    return this.get('/coupons');
  }
  async createCoupon(data: any): Promise<any> {
    return this.post('/coupons', data);
  }
  async updateCoupon(id: string, data: any): Promise<any> {
    return this.put(`/coupons/${id}`, data);
  }
  async deleteCoupon(id: string): Promise<any> {
    return this.delete(`/coupons/${id}`);
  }
  async applyCoupon(code: string): Promise<any> {
    return this.post('/coupons/apply', { code });
  }

  // ==================== دوال إضافية ====================
  async uploadImage(file: File, type: string = 'general'): Promise<{ imageUrl: string }> {
    return this.upload('/upload', file, type);
  }
  async getDashboardStats(): Promise<any> {
    return this.get('/dashboard/stats');
  }
  async getNotifications(): Promise<any[]> {
    return this.get('/notifications');
  }
  async markNotificationRead(notificationId: string): Promise<any> {
    return this.patch(`/notifications/${notificationId}/read`);
  }
}

export default new ApiService();