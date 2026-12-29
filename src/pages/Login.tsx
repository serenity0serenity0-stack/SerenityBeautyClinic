import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useAuth } from '@/hooks/useAuth'
import { firstAllowedPage } from '@/lib/permissions'
import { motion } from 'framer-motion'
import { Mail, Lock, LogIn, Loader2, Globe } from 'lucide-react'
import logo from '../assets/serenity-logo.png'

// Validation schema
const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
})

type LoginFormInputs = z.infer<typeof loginSchema>

/**
 * Serenity Beauty Clinic - Login Page
 * 
 * - Single admin authentication
 * - Pink & women-themed design
 * - Supports Arabic/English with RTL support
 * - Beauty clinic branding
 */
export default function Login() {
  const navigate = useNavigate()
  const { signIn, loading: authLoading, error: authError, role, permissions, logoutReason } = useAuth()
  const { t, i18n } = useTranslation()
  const [isSubmitting, setIsSubmitting] = useState(false)

  // The language switch only existed after sign-in, so someone who reads
  // English had to log in blind. Same effect as the header toggle.
  const switchLanguage = () => {
    const next = i18n.language === 'ar' ? 'en' : 'ar'
    i18n.changeLanguage(next)
    localStorage.setItem('language', next)
    document.documentElement.lang = next
    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr'
  }

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormInputs>({
    resolver: zodResolver(loginSchema),
  })

  const isRTL = i18n.language === 'ar'

  // Redirect if already logged in
  if (!authLoading && role) {
    navigate(firstAllowedPage(role, permissions), { replace: true })
    return null
  }

  const onSubmit = async (data: LoginFormInputs) => {
    setIsSubmitting(true)
    const { error } = await signIn(data.email, data.password)
    setIsSubmitting(false)

    if (!error) {
      // Redirect will happen via role change detection
    }
  }

  return (
    <div
      dir={isRTL ? 'rtl' : 'ltr'}
      className="force-dark min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 flex items-center justify-center p-4 relative overflow-hidden"
    >
      {/* Animated background gradient - Pink theme */}
      <div className="absolute inset-0 overflow-hidden">
        {/* Pink glow orbs */}
        <motion.div
          animate={{ x: [0, 30, 0], y: [0, -30, 0] }}
          transition={{ duration: 20, repeat: Infinity }}
          className="absolute -top-32 -right-32 w-96 h-96 bg-hot-pink/10 rounded-full blur-3xl"
        />
        <motion.div
          animate={{ x: [0, -30, 0], y: [0, 30, 0] }}
          transition={{ duration: 18, repeat: Infinity }}
          className="absolute -bottom-32 -left-32 w-96 h-96 bg-deep-pink/5 rounded-full blur-3xl"
        />

        {/* Subtle pink grid pattern */}
        <div
          className="absolute inset-0 opacity-5"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(205, 180, 219, 0.25) 1px, transparent 1px), linear-gradient(0deg, rgba(205, 180, 219, 0.25) 1px, transparent 1px)',
            backgroundSize: '50px 50px',
          }}
        />
      </div>

      {/* Login Card */}
      <motion.div
        initial={{ opacity: 0, y: 40, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: 'easeOut' }}
        className="relative w-full max-w-md"
      >
      <button
        type="button"
        onClick={switchLanguage}
        aria-label={i18n.language === 'ar' ? 'Switch to English' : 'التبديل إلى العربية'}
        className="absolute -top-12 end-0 inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs text-white/80 transition hover:bg-white/20"
      >
        <Globe size={14} aria-hidden="true" />
        {i18n.language === 'ar' ? 'English' : 'العربية'}
      </button>
        <div className="backdrop-blur-2xl bg-gradient-to-br from-white/15 via-white/5 to-white/10 border border-white/20 rounded-3xl p-12 shadow-2xl">
          {/* Header with Beauty Icon */}
          <div className="text-center mb-10">
            {/* Logo */}
            <motion.div
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="inline-flex items-center justify-center w-20 h-20 bg-gradient-to-br from-hot-pink/30 to-deep-pink/20 rounded-full mb-6 border border-hot-pink/50"
            >
              <img
                src={logo}
                alt={t('common.appName')}
                className="w-14 h-14 object-contain rounded-full"
              />
            </motion.div>

            {/* Title */}
            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="text-3xl font-bold bg-gradient-to-r from-white via-white to-hot-pink bg-clip-text text-transparent mb-3"
            >
              {t('common.appName') || 'Serenity Beauty Clinic'}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.5, delay: 0.4 }}
              className="text-hot-pink/60 text-sm font-light tracking-wide"
            >
              {t('common.login') || 'Sign in to your account'}
            </motion.p>
          </div>

          {/* Force logout / session revocation message */}
          {logoutReason && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="mb-6 p-4 bg-amber-500/20 border border-amber-400/50 rounded-xl backdrop-blur-sm"
            >
              <p className="text-amber-200 text-sm font-medium">{logoutReason}</p>
            </motion.div>
          )}

          {/* Error Message */}
          {authError && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="mb-6 p-4 bg-red-500/20 border border-red-400/50 rounded-xl backdrop-blur-sm"
            >
              <p className="text-red-200 text-sm font-medium">{authError}</p>
            </motion.div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {/* Email Field */}
            <motion.div
              initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
            >
              <label className="block text-white/80 text-sm font-semibold mb-3 tracking-wide">
                {t('common.email') || 'Email'}
              </label>
              <div className="relative group">
                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-hot-pink/60 group-focus-within:text-hot-pink transition duration-300" />
                <input
                  type="email"
                  placeholder={isRTL ? 'بريدك@example.com' : 'your@email.com'}
                  {...register('email')}
                  disabled={isSubmitting || authLoading}
                  className={`w-full bg-white/10 border border-white/20 hover:border-white/30 rounded-xl pl-12 pr-4 py-4 text-white placeholder-gray-400 text-base focus:outline-none focus:border-hot-pink/60 focus:bg-white/15 focus:ring-2 focus:ring-hot-pink/20 transition duration-300 backdrop-blur-sm ${
                    errors.email ? 'border-red-500/50 focus:border-red-500/60' : ''
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                />
              </div>
              {errors.email && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-red-400 text-xs mt-2 font-medium"
                >
                  {errors.email.message}
                </motion.p>
              )}
            </motion.div>

            {/* Password Field */}
            <motion.div
              initial={{ opacity: 0, x: isRTL ? 20 : -20 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.4 }}
            >
              <label className="block text-white/80 text-sm font-semibold mb-3 tracking-wide">
                {t('common.password') || 'Password'}
              </label>
              <div className="relative group">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-hot-pink/60 group-focus-within:text-hot-pink transition duration-300" />
                <input
                  type="password"
                  placeholder="••••••••"
                  {...register('password')}
                  disabled={isSubmitting || authLoading}
                  className={`w-full bg-white/10 border border-white/20 hover:border-white/30 rounded-xl pl-12 pr-4 py-4 text-white placeholder-gray-400 text-base focus:outline-none focus:border-hot-pink/60 focus:bg-white/15 focus:ring-2 focus:ring-hot-pink/20 transition duration-300 backdrop-blur-sm ${
                    errors.password ? 'border-red-500/50 focus:border-red-500/60' : ''
                  } disabled:opacity-50 disabled:cursor-not-allowed`}
                />
              </div>
              {errors.password && (
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-red-400 text-xs mt-2 font-medium"
                >
                  {errors.password.message}
                </motion.p>
              )}
            </motion.div>

            {/* Login Button */}
            <motion.button
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.5 }}
              whileHover={{ scale: 1.02, boxShadow: '0 20px 40px rgba(139, 92, 176, 0.35)' }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={isSubmitting || authLoading}
              className="w-full bg-gradient-to-r from-pink-600 via-pink-700 to-pink-800 hover:from-pink-700 hover:via-pink-800 hover:to-pink-800 text-white font-bold py-4 rounded-xl transition duration-300 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-pink-500/30 border border-pink-500/50"
            >
              {isSubmitting || authLoading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{t('common.loading') || 'جاري تسجيل الدخول...'}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-5 h-5" />
                  <span>{t('common.login') || 'Sign In'}</span>
                </>
              )}
            </motion.button>
          </form>
        </div>

        {/* Footer */}
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.7 }}
          className="text-center text-white/30 text-xs mt-10 font-light"
        >
          💅 Serenity Beauty Clinic
        </motion.p>
      </motion.div>
    </div>
  )
}
