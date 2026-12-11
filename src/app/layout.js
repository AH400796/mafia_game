import { Inter, Playfair_Display } from "next/font/google";
import StyledComponentsRegistry from "@/lib/registry";
import GlobalStyle from "@/lib/GlobalStyle";

const inter = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-inter" });
const playfair = Playfair_Display({ subsets: ["latin", "cyrillic"], variable: "--font-playfair" });

export const metadata = {
  title: "Мафія",
  description: "Записник гри в мафію",
};

export default function RootLayout({ children }) {
  return (
    <html lang="uk" className={`${inter.variable} ${playfair.variable}`}>
      <body>
        <StyledComponentsRegistry>
          <GlobalStyle />
          {children}
        </StyledComponentsRegistry>
      </body>
    </html>
  );
}
