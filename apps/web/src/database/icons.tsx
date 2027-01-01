import { ArrowUpRight, Banknote, DollarSign, Fingerprint, IndianRupee, JapaneseYen, PoundSterling, SwissFranc, TurkishLira, Loader, Phone, UserPen, MousePointerClick, AtSign, Calendar, CheckSquare, Clock, Euro, Hash, Link, List, Paperclip, Percent, Puzzle, Sigma, SquareFunction, Tag, Text, Type, User, UserCheck } from "lucide-react";
import type { PropertyType } from "@nootion/shared";

/** The sign of a currency column, by its currency: the euro, the dollar… or a banknote for the others. */
const CURRENCY_ICONS: Record<string, typeof Euro> = {
  EUR: Euro,
  USD: DollarSign,
  CAD: DollarSign,
  AUD: DollarSign,
  NZD: DollarSign,
  HKD: DollarSign,
  SGD: DollarSign,
  MXN: DollarSign,
  GBP: PoundSterling,
  JPY: JapaneseYen,
  CNY: JapaneseYen,
  CHF: SwissFranc,
  INR: IndianRupee,
  TRY: TurkishLira,
};

export const currencyIcon = (currency: string | undefined) => CURRENCY_ICONS[currency ?? "EUR"] ?? Banknote;

/** The icon of a column's type; a currency column shows the sign of its `currency`. */
export function PropertyIcon({ type, currency, size = 14 }: { type: PropertyType; currency?: string; size?: number }) {
  const Icon = type === "currency" ? currencyIcon(currency) : {
    title: Type,
    text: Text,
    number: Hash,
    currency: Euro,
    percent: Percent,
    date: Calendar,
    select: Tag,
    multi_select: List,
    status: Loader,
    checkbox: CheckSquare,
    url: Link,
    email: AtSign,
    phone: Phone,
    person: User,
    file: Paperclip,
    created_time: Clock,
    last_edited_time: Clock,
    created_by: UserCheck,
    last_edited_by: UserPen,
    unique_id: Fingerprint,
    relation: ArrowUpRight,
    rollup: Sigma,
    formula: SquareFunction,
    button: MousePointerClick,
    plugin: Puzzle,
  }[type];
  return <Icon size={size} className="shrink-0 text-neutral-400" />;
}
