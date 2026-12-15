export function localizedText<T extends string>(isArabic: boolean, arabic: T, english: T): T {
  return isArabic ? arabic : english;
}
