import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney as formatMoneyShared } from '@/utils/formatCurrency'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/db/supabase'

interface ReceiptItem {
  name: string
  price: number
  quantity?: number
  unitLabel?: string
  bonusQuantity?: number
}

interface ReceiptProps {
  client_name: string
  client_phone?: string
  barber_name?: string
  transactionId: string
  invoiceNo?: number
  date: string
  time: string
  items: ReceiptItem[]
  subtotal: number
  discount: number
  discount_type: 'percentage' | 'fixed'
  total: number
  payment_method: string
  paperWidth?: string
  tax?: number
  showDeveloperCredits?: boolean
  /** Cash the client handed over on an on-account sale. */
  paidNow?: number
}

const paymentMethodMap: Record<string, string> = {
  cash: 'receipt.cash',
  card: 'receipt.card',
  wallet: 'receipt.wallet',
  on_account: 'receipt.on_account',
}

const formatMoney = (amount: number, language: string): string =>
  formatMoneyShared(amount, language)

const formatArabicDate = (date: string, language: string): string => {
  try {
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date(`${date}T12:00:00`))
  } catch {
    return date
  }
}

const formatArabicTime = (time: string, t: (k: string) => string): string => {
  const parts = time.split(':')
  if (parts.length < 2) return time
  let hours = parseInt(parts[0], 10)
  const suffix = hours >= 12 ? t('receipt.pm') : t('receipt.am')
  hours = hours % 12 || 12
  return `${String(hours).padStart(2, '0')}:${parts[1]} ${suffix}`
}

export const ReceiptTemplate = React.forwardRef<HTMLDivElement, ReceiptProps>(
  (
    {
      client_name,
      client_phone,
      barber_name,
      invoiceNo,
      date,
      time,
      items,
      subtotal,
      discount,
      discount_type,
      total,
      payment_method,
      paperWidth = '80mm',
      tax = 0,
      showDeveloperCredits = false,
      paidNow = 0,
    },
    ref
  ) => {
    const { t, i18n } = useTranslation()
    const { clinicId } = useAuth()
    const [shopName, setShopName] = useState('Serenity Beauty Clinic')
    const [shopPhone, setShopPhone] = useState('')
    const [shopAddress, setShopAddress] = useState('')
    const [taxNumber, setTaxNumber] = useState('')
    const [shopLogo, setShopLogo] = useState('')

    useEffect(() => {
      if (!clinicId) return
      let cancelled = false

      const fetchClinic = async () => {
        try {
          const [settingsRes, clinicRes] = await Promise.all([
            supabase
              .from('settings')
              .select('key, value')
              .eq('clinic_id', clinicId),
            supabase
              .from('clinic')
              .select('name, phone, email, city, description, logo_url, website')
              .eq('id', clinicId)
              .maybeSingle(),
          ])

          if (cancelled) return

          const settingsMap: Record<string, any> = {}
          ;(settingsRes.data || []).forEach((item: any) => {
            settingsMap[item.key] = item.value
          })

          const clinic = clinicRes.data
          setShopName(settingsMap['clinicName'] || clinic?.name || 'Serenity Beauty Clinic')
          setShopPhone(settingsMap['clinicPhone'] || clinic?.phone || '')
          setShopAddress(settingsMap['clinicAddress'] || clinic?.description || clinic?.city || '')
          setTaxNumber(settingsMap['taxNumber'] || '')
          setShopLogo(settingsMap['clinicLogo'] || clinic?.logo_url || '')
        } catch (err) {
          console.error('Error fetching receipt settings:', err)
        }
      }

      fetchClinic()
      return () => {
        cancelled = true
      }
    }, [clinicId])

    const discountAmount =
      discount_type === 'percentage' ? (subtotal * discount) / 100 : discount

    const discountLabel = discount_type === 'percentage' ? `${discount.toFixed(0)}%` : ''

    const divider = { borderBottom: '1px dashed #000', margin: '4px 0' }
    const rowSpace = {
      display: 'flex',
      justifyContent: 'space-between',
      fontSize: '11px',
      lineHeight: '1.6',
      alignItems: 'center',
    }

    return (
      <div
        ref={ref}
        id="receipt-container"
        data-paper={paperWidth}
        style={{
          width: paperWidth,
          maxWidth: paperWidth,
          margin: '0 auto',
          padding: '4px 2px',
          background: '#ffffff',
          color: '#000000',
          fontFamily: "'Cairo', 'Segoe UI', 'Tahoma', Arial, sans-serif",
          direction: i18n.language === 'ar' ? 'rtl' : 'ltr',
          textAlign: 'right',
          fontSize: '11px',
          lineHeight: '1.4',
          boxSizing: 'border-box',
          overflowWrap: 'break-word',
          wordBreak: 'break-word',
        }}
      >
        {/* Header: logo, clinic name, receipt title */}
        <div style={{ textAlign: 'center', marginBottom: '6px' }}>
          {shopLogo && (
            <img
              src={shopLogo}
              alt=""
              style={{
                display: 'block',
                margin: '0 auto 4px',
                maxWidth: '80%',
                maxHeight: '16mm',
                width: 'auto',
                height: 'auto',
                objectFit: 'contain',
              }}
            />
          )}
          <div style={{ fontSize: '16px', fontWeight: '800', lineHeight: '1.3' }}>{shopName}</div>
          <div style={{ fontSize: '13px', fontWeight: '700', marginTop: '4px' }}>{t('receipt.tax_receipt')}</div>
          <div style={{ fontSize: '10px', marginTop: '2px' }}>
            {formatArabicDate(date, i18n.language)} • {formatArabicTime(time, t)}
          </div>
          {taxNumber && <div style={{ fontSize: '10px' }}>{t('receipt.tax_number')} {taxNumber}</div>}
          {invoiceNo && (
            <div style={{ fontSize: '12px', fontWeight: '800', marginTop: '2px' }}>
              {t('receipt.invoice_no')} {invoiceNo}
            </div>
          )}
        </div>

        <div style={divider} />

        {/* Customer / Doctor */}
        <div style={{ marginBottom: '4px' }}>
          <div style={rowSpace}>
            <span style={{ color: '#555555' }}>{t('receipt.client')}</span>
            <span style={{ fontWeight: '700' }}>{client_name}</span>
          </div>
          {client_phone && (
            <div style={rowSpace}>
              <span style={{ color: '#555555' }}>{t('receipt.phone')}</span>
              <span>{client_phone}</span>
            </div>
          )}
          {barber_name && (
            <div style={rowSpace}>
              <span style={{ color: '#555555' }}>{t('receipt.doctor')}</span>
              <span style={{ fontWeight: '700' }}>{barber_name}</span>
            </div>
          )}
        </div>

        <div style={divider} />

        {/* Services table */}
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px', marginBottom: '4px' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'right', fontWeight: '700', paddingBottom: '2px' }}>{t('receipt.col_service')}</th>
              <th style={{ textAlign: 'center', fontWeight: '700', paddingBottom: '2px' }}>{t('receipt.col_qty')}</th>
              <th style={{ textAlign: 'center', fontWeight: '700', paddingBottom: '2px' }}>{t('receipt.col_price')}</th>
              <th style={{ textAlign: 'left', fontWeight: '700', paddingBottom: '2px' }}>{t('receipt.col_total')}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, idx) => {
              const qty = item.quantity || 1
              return (
                <tr key={idx}>
                  <td style={{ textAlign: 'right', padding: '1px 0', verticalAlign: 'top' }}>
                    {item.name}
                    {(item.bonusQuantity || 0) > 0 && (
                      <div style={{ fontSize: '9px', color: '#555555', fontWeight: '600' }}>
                        + {t('receipt.bonus_added', { count: item.bonusQuantity, unit: item.unitLabel || '' })}
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'center', padding: '1px 0' }}>{qty}</td>
                  <td style={{ textAlign: 'center', padding: '1px 0' }}>{formatMoney(item.price, i18n.language)}</td>
                  <td style={{ textAlign: 'left', padding: '1px 0', fontWeight: '700', whiteSpace: 'nowrap' }}>
                    {formatMoney(item.price * qty, i18n.language)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>

        <div style={divider} />

        {/* Totals */}
        <div style={{ fontSize: '10px', marginBottom: '2px' }}>
          <div style={rowSpace}>
            <span style={{ color: '#555555' }}>{t('receipt.subtotal')}</span>
            <span>{formatMoney(subtotal, i18n.language)}</span>
          </div>
          {discountAmount > 0 && (
            <div style={{ ...rowSpace, color: '#c41e3a' }}>
              <span style={{ color: '#555555' }}>{t('receipt.discount')} {discountLabel && `(${discountLabel})`}</span>
              <span>-{formatMoney(discountAmount, i18n.language)}</span>
            </div>
          )}
          {tax > 0 && (
            <div style={rowSpace}>
              <span style={{ color: '#555555' }}>{t('receipt.tax')}</span>
              <span>{formatMoney(tax, i18n.language)}</span>
            </div>
          )}
        </div>

        <div style={{ borderBottom: '2px solid #000', margin: '4px 0' }} />

        <div
          style={{
            textAlign: 'center',
            fontSize: '15px',
            fontWeight: '800',
            margin: '4px 0',
            padding: '2px 0',
          }}
        >
          {t('receipt.total')} {formatMoney(total, i18n.language)}
        </div>

        {paidNow > 0 && (
          <div style={{ textAlign: 'center', fontSize: '11px', marginBottom: '4px' }}>
            <span style={{ color: '#555555' }}>{t('receipt.paid_now')} </span>
            <span style={{ fontWeight: '700' }}>{formatMoney(paidNow, i18n.language)}</span>
          </div>
        )}

        <div style={divider} />

        <div style={{ textAlign: 'center', fontSize: '10px', marginBottom: '6px' }}>
          <span style={{ color: '#555555' }}>{t('receipt.payment_method')} </span>
          <span style={{ fontWeight: '700' }}>{paymentMethodMap[payment_method] ? t(paymentMethodMap[payment_method]) : payment_method}</span>
        </div>

        <div style={divider} />

        {/* Footer */}
        <div style={{ textAlign: 'center', fontSize: '11px', fontWeight: '700', marginBottom: '2px' }}>
          {t('receipt.thanks')}
        </div>
        <div style={{ textAlign: 'center', fontSize: '10px', marginBottom: '4px' }}>
          {t('receipt.thanks_again')}
        </div>

        {(shopPhone || shopAddress) && (
          <>
            <div style={divider} />
            <div style={{ textAlign: 'center', fontSize: '9px', color: '#444444', paddingTop: '2px' }}>
              {shopPhone && <div>{shopPhone}</div>}
              {shopAddress && <div>{shopAddress}</div>}
            </div>
          </>
        )}

        {showDeveloperCredits && (
          <div
            style={{
              textAlign: 'center',
              fontSize: '8px',
              color: '#888888',
              marginTop: '4px',
              paddingTop: '3px',
              borderTop: '1px solid #000',
            }}
          >
            <div style={{ fontWeight: '700', marginBottom: '1px' }}>YousefTech</div>
            <div>01000139417</div>
          </div>
        )}
      </div>
    )
  }
)

ReceiptTemplate.displayName = 'ReceiptTemplate'
