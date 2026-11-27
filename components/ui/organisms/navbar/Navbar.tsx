import { cn } from "utils/utils";
import { Link } from "@/components/ui/atoms/typography/Link";
import Image from "next/image";

interface NavbarProps {
  className?: string;
}

const Navbar = ({ className }: NavbarProps) => {
  return (
    <header className={cn("flex items-center justify-center py-4", className)}>
      <nav className="flex items-center justify-center py-4">
        <Link href="/">
          <Image src="/svgs/dLogos-small.svg" alt="dLogos" width={36} height={36} className="w-[36px] h-[36px]" />
        </Link>
      </nav>
    </header>
  );
};

export default Navbar;