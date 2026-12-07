import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '@/hooks/useCart';
import { useFavorites } from '@/hooks/useFavorites';
import type { CartItem } from '@/services/types';
import api from '@/services/api';
import { formatPrice } from '@/utils/currency';
import { getImageUrl } from '@/utils/imageHelpers';
import { isCustomDomain, getCurrentHost, getCurrentSubdomain } from '@/utils/subdomain';
import { applyStorefrontTheme, sf } from '@/utils/storefrontTheme';
import { getStorefrontPath } from '@/utils/storefrontPaths';
import StorefrontSeo from '@/components/storefront/StorefrontSeo';

type ShoppingSection = 'cart' | 'favorites';

const PublicShoppingPage: React.FC<{ section?: ShoppingSection }> = ({ section }) => {
  const { slug } = useParams<{ slug: string }>();
  const [business, setBusiness] = useState<any>(null);
  const [error, setError] = useState('');
  const [loadingBusiness, setLoadingBusiness] = useState(true);
  const { cart, updateQuantity, removeFromCart, clearCart, getCartTotal, isInitialized, addToCart } = useCart(business?.id);
  const { loading: loadingFavorites, getAllFavorites, removeFromFavorites } = useFavorites();
  const activeSection = section || (window.location.pathname.endsWith('/favorites') ? 'favorites' : 'cart');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        setLoadingBusiness(true);
        setError('');
        let identifier = slug || getCurrentSubdomain();
        if (!identifier && isCustomDomain()) {
          const response: any = await api.get('/public/resolve-host', { host: getCurrentHost() });
          const payload = response?.data ?? response;
          identifier = payload?.identifier || payload?.slug || '';
        }
        if (!identifier) throw new Error('تعذر تحديد المتجر');
        const response: any = await api.get(`/public/${encodeURIComponent(identifier)}`);
        const data = response?.data || response;
        if (!data?.id) throw new Error('تعذر تحميل بيانات المتجر');
        if (!cancelled) setBusiness(data);
      } catch (loadError: any) {
        if (!cancelled) setError(loadError?.message || 'تعذر تحميل بيانات المتجر');
      } finally {
        if (!cancelled) setLoadingBusiness(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!business) return;
    return applyStorefrontTheme(business, business.type === 'store' ? 'store' : 'restaurant');
  }, [business]);

  const catalogItems = useMemo(() => {
    if (!business) return [];
    if (business.type === 'store') return business.products || [];
    return [
      ...(business.menuItems || []),
      ...(business.categories || []).flatMap((category: any) => category.menuItems || [])
    ];
  }, [business]);

  const catalogIds = useMemo(() => new Set(catalogItems.map((item: any) => item.id)), [catalogItems]);
  const favorites = useMemo(
    () => getAllFavorites().filter((item) => catalogIds.has(item.id)),
    [catalogIds, getAllFavorites]
  );
  const homePath = getStorefrontPath(business?.slug || slug);
  const currency = business?.currency || 'SYP';

  if (loadingBusiness || (activeSection === 'cart' && !isInitialized) || (activeSection === 'favorites' && loadingFavorites)) {
    return <div style={pageStyle}><p>جارٍ التحميل…</p></div>;
  }

  if (error || !business) {
    return <div style={pageStyle}><p role="alert">{error || 'تعذر تحميل المتجر'}</p><Link to={homePath}>العودة</Link></div>;
  }

  const format = (price: number) => formatPrice(price, currency);
  const buttonStyle: React.CSSProperties = {
    border: `1px solid ${sf.border}`,
    borderRadius: 10,
    background: sf.card,
    color: sf.text,
    padding: '9px 13px',
    cursor: 'pointer',
    font: 'inherit',
    fontWeight: 700
  };

  return (
    <div dir="rtl" style={pageStyle}>
      <StorefrontSeo
        business={business}
        type={business.type === 'store' ? 'store' : 'restaurant'}
        itemCount={catalogItems.length}
      />
      <main style={{ width: 'min(100% - 32px, 900px)', margin: '0 auto', padding: '28px 0 56px' }}>
        <Link to={homePath} style={{ color: sf.primary, fontWeight: 700, textDecoration: 'none' }}>
          ← العودة إلى {business.name}
        </Link>
        <header style={{ margin: '24px 0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900 }}>{activeSection === 'cart' ? 'سلة التسوق' : 'المفضلة'}</h1>
            <p style={{ margin: '6px 0 0', color: sf.muted }}>{business.name}</p>
          </div>
          {activeSection === 'cart' && cart.length > 0 && (
            <button type="button" onClick={clearCart} style={buttonStyle}>إفراغ السلة</button>
          )}
        </header>

        {activeSection === 'cart' ? (
          cart.length === 0 ? (
            <EmptyState message="سلتك فارغة حالياً." homePath={homePath} buttonStyle={buttonStyle} />
          ) : (
            <>
              <div style={{ display: 'grid', gap: 12 }}>
                {cart.map((item: CartItem) => (
                  <article key={item.variantKey || `${item.id}-${item.size || ''}`} style={cardStyle}>
                    <ItemImage image={item.image} name={item.name} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <strong>{item.name}</strong>
                      {item.size && <p style={mutedText}>المقاس: {item.size}</p>}
                      {!!item.addons?.length && <p style={mutedText}>{item.addons.join('، ')}</p>}
                      <p style={{ margin: '7px 0 0', color: sf.primary, fontWeight: 800 }}>{format(Number(item.price) || 0)}</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button type="button" aria-label={`تقليل كمية ${item.name}`} onClick={() => updateQuantity(item.id, item.quantity - 1, item.size, item.addons, item.variantKey)} style={buttonStyle}>−</button>
                      <span aria-live="polite" style={{ minWidth: 20, textAlign: 'center', fontWeight: 800 }}>{item.quantity}</span>
                      <button type="button" aria-label={`زيادة كمية ${item.name}`} onClick={() => updateQuantity(item.id, item.quantity + 1, item.size, item.addons, item.variantKey)} style={buttonStyle}>+</button>
                    </div>
                    <button type="button" aria-label={`إزالة ${item.name}`} onClick={() => removeFromCart(item.id, item.size, item.addons, item.variantKey)} style={{ ...buttonStyle, color: '#b42318' }}>إزالة</button>
                  </article>
                ))}
              </div>
              <div style={{ ...cardStyle, marginTop: 18, justifyContent: 'space-between' }}>
                <strong>الإجمالي</strong>
                <strong style={{ color: sf.primary, fontSize: 20 }}>{format(getCartTotal())}</strong>
              </div>
              <p style={{ color: sf.muted, lineHeight: 1.8 }}>أكمل الطلب من واجهة المتجر عند الانتهاء من مراجعة سلتك.</p>
              <Link
                to={homePath}
                state={{ openCart: true }}
                style={{ ...buttonStyle, display: 'inline-block', textDecoration: 'none', background: sf.accent, color: sf.onAccent, marginInlineEnd: 8 }}
              >
                إتمام الطلب
              </Link>
              <Link to={homePath} style={{ ...buttonStyle, display: 'inline-block', textDecoration: 'none', background: sf.accent, color: sf.onAccent }}>
                متابعة التسوق
              </Link>
            </>
          )
        ) : favorites.length === 0 ? (
          <EmptyState message="لا توجد عناصر مفضلة لهذا المتجر بعد." homePath={homePath} buttonStyle={buttonStyle} />
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
            {favorites.map((item) => (
              <article key={item.id} style={cardStyle}>
                <ItemImage image={item.image} name={item.name} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{item.name}</strong>
                  <p style={{ margin: '7px 0 0', color: sf.primary, fontWeight: 800 }}>{format(Number(item.price) || 0)}</p>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => addToCart({
                      id: item.id,
                      name: item.name,
                      price: Number(item.price) || 0,
                      originalPrice: Number(item.price) || 0,
                      quantity: 1,
                      image: item.image
                    } as CartItem)}
                    style={buttonStyle}
                  >
                    أضف للسلة
                  </button>
                  <button type="button" onClick={() => removeFromFavorites(item.id)} style={{ ...buttonStyle, color: '#b42318' }}>
                    إزالة
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};

const EmptyState: React.FC<{ message: string; homePath: string; buttonStyle: React.CSSProperties }> = ({ message, homePath, buttonStyle }) => (
  <div style={{ ...cardStyle, flexDirection: 'column', justifyContent: 'center', padding: 36, textAlign: 'center' }}>
    <p style={{ color: sf.muted, margin: '0 0 16px' }}>{message}</p>
    <Link to={homePath} style={{ ...buttonStyle, textDecoration: 'none' }}>تصفح المتجر</Link>
  </div>
);

const ItemImage: React.FC<{ image?: string; name: string }> = ({ image, name }) => (
  image
    ? <img src={getImageUrl(image)} alt={name} width={72} height={72} style={{ width: 72, height: 72, borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} />
    : <div aria-hidden="true" style={{ width: 72, height: 72, borderRadius: 12, background: sf.surface, display: 'grid', placeItems: 'center', flexShrink: 0 }}>🛍️</div>
);

const pageStyle: React.CSSProperties = {
  minHeight: '100vh',
  background: sf.bg,
  color: sf.text,
  fontFamily: sf.font
};
const cardStyle: React.CSSProperties = {
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  gap: 12,
  padding: 14,
  border: `1px solid ${sf.border}`,
  borderRadius: 16,
  background: sf.card,
  boxShadow: `0 8px 24px ${sf.shadow}`
};
const mutedText: React.CSSProperties = { margin: '5px 0 0', color: sf.muted, fontSize: 13 };

export default PublicShoppingPage;
