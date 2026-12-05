import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "material-symbols/outlined.css";
import "./globals.css";
import { ThemeProvider } from "@/shared/components/ThemeProvider";
import "@/lib/network/initOutboundProxy"; // Auto-initialize outbound proxy env
import "@/shared/services/bootstrap"; // Auto-run initializeApp (watchdog, auto-resume tunnel)
import { initConsoleLogCapture } from "@/lib/consoleLogBuffer";
import { RuntimeI18nProvider } from "@/i18n/RuntimeI18nProvider";
import { AgentationToolbar } from "@/shared/components/AgentationToolbar";

// Hook console immediately at module load time (server-side only, runs once)
initConsoleLogCapture();

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin", "vietnamese"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata = {
  title: "9Router - AI Infrastructure Management",
  description: "One endpoint for all your AI providers. Manage keys, monitor usage, and scale effortlessly.",
  icons: {
    icon: "/favicon.svg",
  },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0e18" },
    { media: "(prefers-color-scheme: light)", color: "#e9effa" },
  ],
  colorScheme: "dark light",
};

const THEME_INIT_SCRIPT = `(function(){try{var raw=localStorage.getItem("theme");var mode="dark";if(raw){var p=JSON.parse(raw);if(p&&p.state&&p.state.theme==="light")mode="light";else if(raw==="light")mode="light";}var r=document.documentElement;r.classList.add("fonts-loaded");if(mode==="light"){r.classList.remove("dark");r.classList.add("light");r.style.colorScheme="light";}else{r.classList.remove("light");r.classList.add("dark");r.style.colorScheme="dark";}}catch(e){}})();`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="dark fonts-loaded" style={{ colorScheme: "dark" }} suppressHydrationWarning>
      <head>
        <meta name="color-scheme" content="dark light" />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body
        className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} font-sans antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider>
          <RuntimeI18nProvider>
            {children}
            <AgentationToolbar />
          </RuntimeI18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
