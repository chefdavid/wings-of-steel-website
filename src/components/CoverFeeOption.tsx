// The "cover the card fee" tick box for checkouts on a dark background.
import { totalCoveringFee } from '../utils/cardFee'

const money = (n: number) => `$${n.toFixed(2).replace(/\.00$/, '')}`

export default function CoverFeeOption({
  id,
  amount,
  checked,
  onChange,
  disabled = false,
}: {
  id: string
  /** The order total in dollars before the fee. */
  amount: number
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}) {
  const charge = totalCoveringFee(amount)
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-steel-blue/40 bg-dark-steel/60 px-4 py-3">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 cursor-pointer rounded text-yellow-400 focus:ring-2 focus:ring-yellow-400/50"
      />
      <span className="text-sm text-gray-200">
        Add {money(charge - amount)} to cover the card fee, so Wings of Steel receives the full {money(amount)}
        {checked && <span className="block font-semibold text-white">You will be charged {money(charge)}.</span>}
      </span>
    </label>
  )
}
