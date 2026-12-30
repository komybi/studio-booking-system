import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import 'driver.js/dist/driver.css'
import './globals.css'
import ProductTour from '@/components/product-tour'

export const metadata: Metadata = {
  title: 'Studio Booking System',
  description: 'ENA Studio Booking System',
  icons: {
    icon: [
      {
        url: '/ena-logo.png',
      },
    ],
    apple: '/ena-logo.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: 'white' },
    { media: '(prefers-color-scheme: dark)', color: 'black' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <body className="antialiased">
        {children}
        <ProductTour />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
