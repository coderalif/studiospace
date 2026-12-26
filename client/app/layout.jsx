import "./globals.css";
import { AppProviders } from "../components/AppProviders";
import { Header } from "../components/Header";
import { Footer } from "../components/Footer";

export const metadata = {
  title: "StudioSpace — Premium Creative Studio Booking",
  description:
    "Discover and book world-class creative studios, production spaces, and distinctive venues for photography, film, music, and more.",
  keywords: "studio booking, creative space, photo studio, music studio, podcast studio, film stage",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body>
        {/* Shared providers, navigation, and footer wrap every route. */}
        <AppProviders>
          <Header />
          <main>{children}</main>
          <Footer />
        </AppProviders>
      </body>
    </html>
  );
}
