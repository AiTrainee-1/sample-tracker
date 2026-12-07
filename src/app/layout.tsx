import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-jetbrains", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Sample Tracker · UK Textiles", template: "%s · UK Textiles Sample Tracker" },
  description: "Sample development, production and bulk-conversion tracking for the UK Textiles sample room.",
};

export const viewport: Viewport = {
  themeColor: "#0b1630",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={`${jakarta.variable} ${jetbrains.variable} h-full`}>
      <body className="min-h-full">
        {children}
        {/* Frosted toasts along the bottom edge (styled in globals.css, .ukt-toast). */}
        <Toaster
          position="bottom-center"
          closeButton
          visibleToasts={4}
          gap={10}
          offset={{ bottom: "calc(24px + var(--bottom-nav, 0px))" }}
          mobileOffset={{ bottom: "calc(12px + var(--bottom-nav, 0px))", left: 12, right: 12 }}
          toastOptions={{ className: "ukt-toast", duration: 4500 }}
        />
      </body>
    </html>
  );
}
