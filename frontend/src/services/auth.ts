import axios from 'axios';
import api, { getAccountChangedAt } from './api';
import { User, LoginRequest, RegisterRequest, AuthResponse } from './types';


class AuthService {
  /**
   * آخر مستخدمٍ أكّده الخادم في هذا التبويب، مربوطاً برمزه.
   *
   * كل حارس مسارٍ كان يسأل `/auth/me` قبل أن يرسم شيئاً، فينتظر التاجر شاشة
   * تحميلٍ كاملة مع كل انتقال. والعرض لا يمنح صلاحية: الخادم يفحص الدور في
   * كل طلب، وهذا يُراجَع في الخلفية عند كل دخولٍ لصفحة.
   */
  private session: { token: string; user: User; at: number } | null = null;
  private pendingMe: { token: string | null; since: number; promise: Promise<User | null> } | null = null;

  /** يُستدعى بالرمز الذي **طُلبت به** البيانات — لا بالرمز الحاليّ وقت وصولها */
  private rememberSession(token: string, user: User, requestedAt: number): void {
    // خرج ودخل بحسابٍ آخر أثناء الطلب: ردّ الأوّل لا يُنسب إلى الثاني
    if (token !== this.getToken()) return;
    // إعدادٌ لم يكتمل يُعيد التاجر إلى شاشة الإعداد — فلا تُحفظ حالته وإلا
    // أُعيد إليها بعد أن أكمله
    const setupPending =
      (user as any)?.restaurant?.setupCompleted === false || (user as any)?.store?.setupCompleted === false;
    this.session = setupPending ? null : { token, user, at: requestedAt };
  }

  sessionUser(): User | null {
    const { session } = this;
    if (!session || session.token !== this.getToken()) return null;
    // متجرٌ أُنشئ أو خطّةٌ تبدّلت بعد هذه النسخة: يُسأل الخادم أوّلاً
    return session.at > getAccountChangedAt() ? session.user : null;
  }

  sessionAge(): number {
    return this.session ? Date.now() - this.session.at : Infinity;
  }

  // تسجيل الدخول
  async login(data: LoginRequest): Promise<AuthResponse> {
    try {
      console.log('🔍 Login attempt:', data.email);
      const response = await api.post<AuthResponse>('/auth/login', data);
      
      if (response.token) {
        console.log('✅ Login successful, saving token');
        localStorage.setItem('token', response.token);
        localStorage.setItem('user', JSON.stringify(response.user));
        
        // التحقق من أن التوكن محفوظ
        const savedToken = localStorage.getItem('token');
        console.log('🔍 Saved token:', savedToken ? 'Yes' : 'No');
      }
      
      return response;
    } catch (error) {
      console.error('❌ Login error:', error);
      throw error;
    }
  }

  // تسجيل جديد
  async register(data: RegisterRequest): Promise<AuthResponse> {
    try {
      console.log('🔍 Register attempt:', data.email);
      const response = await api.post<AuthResponse>('/auth/register', data);
      
      if (response.token && !response.requiresEmailVerification) {
        console.log('✅ Register successful, saving token');
        localStorage.setItem('token', response.token);
        localStorage.setItem('user', JSON.stringify(response.user));
      }
      
      return response;
    } catch (error) {
      console.error('❌ Register error:', error);
      throw error;
    }
  }

  // الحصول على المستخدم الحالي
  getCurrentUser(): Promise<User | null> {
    // خطّافاتٌ كثيرة في الصفحة الواحدة تسأل السؤال نفسه — نداءٌ واحد يكفيها
    // — ما دام الرمز نفسه ولم يتغيّر الحساب منذ بدأ
    const token = this.getToken();
    const current = this.pendingMe;
    if (current && current.token === token && current.since > getAccountChangedAt()) return current.promise;

    const entry = { token, since: Date.now(), promise: this.fetchCurrentUser() };
    this.pendingMe = entry;
    void entry.promise.finally(() => {
      if (this.pendingMe === entry) this.pendingMe = null;
    });
    return entry.promise;
  }

  private async fetchCurrentUser(): Promise<User | null> {
    const token = this.getToken();
    console.log('🔍 Getting current user, token exists:', !!token);
    
    if (!token) {
      console.log('🔍 No token found');
      return null;
    }

    try {
      console.log('🔍 Fetching current user from API...');
      const requestedAt = Date.now();
      // الغلاف الخام لا `api.get`: ذاك يعيد ردّاً عمره مئة ملّي ثانية، وقد
      // يكون ردّ الحساب السابق
      const user = (await api.client.get('/auth/me')).data?.data as User | undefined;
      
      if (user) {
        console.log('✅ Current user fetched:', user.email);
        if (token === this.getToken()) localStorage.setItem('user', JSON.stringify(user));
        if (!user.role) user.role = 'user';
        this.rememberSession(token, user, requestedAt);
        return user;
      }
      
      return null;
    } catch (error) {
      console.error('❌ Error getting current user:', error);
      
      // إذا فشل الطلب بسبب 401، نسحب التوكن
      if (axios.isAxiosError(error) && error.response?.status === 401) {
        console.log('🔍 Token expired or invalid, logging out');
        if (token === this.getToken()) this.logout();
      }
      
      return null;
    }
  }

  // تسجيل الخروج
  logout(): void {
    console.log('🔍 Logging out');
    this.session = null;
    this.pendingMe = null;
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  }

  // الحصول على التوكن
  getToken(): string | null {
    return localStorage.getItem('token');
  }

  // الحصول على المستخدم من التخزين المحلي
  getUser(): User | null {
    const userStr = localStorage.getItem('user');
    if (userStr) {
      try {
        return JSON.parse(userStr);
      } catch {
        return null;
      }
    }
    return null;
  }

  // التحقق من المصادقة
  isAuthenticated(): boolean {
    const token = this.getToken();
    const user = this.getUser();
    console.log('🔍 isAuthenticated check:', { 
      hasToken: !!token, 
      hasUser: !!user 
    });
    return !!token && !!user;
  }

  // التحقق من صلاحية المالك
  isOwner(): boolean {
    const user = this.getUser();
    return user?.role === 'owner' || user?.role === 'super_admin';
  }

  // التحقق من صلاحية الأدمن
  isAdmin(): boolean {
    const user = this.getUser();
    return user?.role === 'super_admin';
  }

  // التحقق من صلاحية المستخدم العادي
  isUser(): boolean {
    const user = this.getUser();
    return user?.role === 'user';
  }
}

export default new AuthService();
