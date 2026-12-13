import { useCallback, useState } from 'react';
import { roundMoney } from './mobile-erp';

// Editing either field changes only the opening balance. Payments and item
// prices stay independent, and subsequent cart changes recalculate the close.
export function useInvoiceBalance(original: number, total: number, paid: number) {
    const [draft, setDraft] = useState<number | '' | null>(null);
    const [emptyCurrent, setEmptyCurrent] = useState(false);
    const previous = draft === null || draft === '' ? original : draft;
    const change = roundMoney(total - paid);
    const current = roundMoney(previous + change);
    const correction = previous === original ? undefined : { expected: original, value: previous };

    function editPrevious(value: string) {
        setEmptyCurrent(false);
        setDraft(value === '' ? '' : roundMoney(Number(value)));
    }

    function editCurrent(value: string) {
        setEmptyCurrent(value === '');
        setDraft(value === '' ? null : roundMoney(Number(value) - change));
    }

    const reset = useCallback(() => {
        setDraft(null);
        setEmptyCurrent(false);
    }, []);

    return {
        previous, current, correction, reset,
        previousInput: draft ?? original,
        currentInput: emptyCurrent ? '' : current,
        editPrevious, editCurrent,
    };
}
