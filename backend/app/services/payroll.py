"""Pure payroll calculation engine (no Flask, no I/O) — unit-testable.

Defaults model a common Indian monthly payroll:
- Earnings split: Basic = basic_pct% of gross, HRA = hra_pct_of_basic% of
  Basic, Special allowance = remainder.
- Employee PF = pf_rate% of Basic, with the PF wage capped at pf_wage_cap
  and the contribution capped at pf_max (defaults: 12% of min(Basic, 15000),
  max 1800). Employer PF mirrors the employee contribution.
- ESI applies only when gross <= esi_wage_limit (default 21000):
  employee 0.75%, employer 3.25% of paid gross.
- Professional Tax from configurable slabs. Defaults are the Tamil Nadu
  half-yearly slabs expressed as monthly equivalents
  (half-yearly 0/100/235/510/760/1095 -> monthly 0/17/39/85/127/183).
- TDS: new regime FY 2024-25 slabs on annualised gross minus the standard
  deduction (75000), section 87A rebate up to taxable 700000 (max 25000),
  plus health & education cess; monthly TDS = annual tax / 12.
  Marginal relief above 7 lakh and surcharge are NOT modelled (documented
  production gap); pass ``tds_monthly`` to override with a computed figure.
- LOP (loss of pay): earnings are pro-rated by
  (standard_days - lop_days) / standard_days; PF/ESI/PT are then computed
  on the paid amounts. TDS is annualised from full gross (not LOP-adjusted).
- CTC (monthly) = gross + employer PF + employer ESI. Gratuity, bonus and
  insurance are excluded.
All money values are rounded to 2 decimals (paise).
"""
from copy import deepcopy

DEFAULT_PAYROLL_RULES = {
    "basic_pct": 50.0,
    "hra_pct_of_basic": 40.0,
    "pf_rate": 12.0,
    "pf_wage_cap": 15000.0,
    "pf_max": 1800.0,
    "esi_employee_rate": 0.75,
    "esi_employer_rate": 3.25,
    "esi_wage_limit": 21000.0,
    "pt_slabs": [  # TN-like, monthly equivalents; up_to=None means no ceiling
        {"up_to": 21000.0, "amount": 0.0},
        {"up_to": 30000.0, "amount": 17.0},
        {"up_to": 45000.0, "amount": 39.0},
        {"up_to": 60000.0, "amount": 85.0},
        {"up_to": 75000.0, "amount": 127.0},
        {"up_to": None, "amount": 183.0},
    ],
    "standard_days": 30.0,
    "tds": {
        "standard_deduction": 75000.0,
        "cess_pct": 4.0,
        "rebate_taxable_limit": 700000.0,
        "rebate_max": 25000.0,
        # New regime FY 2024-25 (revised): (upper limit, rate %)
        "slabs": [
            {"up_to": 300000.0, "rate": 0.0},
            {"up_to": 700000.0, "rate": 5.0},
            {"up_to": 1000000.0, "rate": 10.0},
            {"up_to": 1200000.0, "rate": 15.0},
            {"up_to": 1500000.0, "rate": 20.0},
            {"up_to": None, "rate": 30.0},
        ],
    },
}


def _money(value):
    return round(float(value) + 0.0, 2)


def merge_rules(rules=None):
    """Deep-merge caller/master rules over the defaults."""
    merged = deepcopy(DEFAULT_PAYROLL_RULES)
    if not rules:
        return merged
    for key, value in rules.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key].update(deepcopy(value))
        else:
            merged[key] = deepcopy(value)
    return merged


def professional_tax(paid_gross, slabs):
    for slab in slabs or []:
        up_to = slab.get("up_to")
        if up_to is None or paid_gross <= float(up_to):
            return _money(slab.get("amount", 0))
    return 0.0


def annual_income_tax(taxable_income, tds_rules):
    """New-regime tax incl. 87A rebate and cess (no surcharge/marginal relief)."""
    tax, lower = 0.0, 0.0
    for slab in tds_rules.get("slabs", []):
        up_to = slab.get("up_to")
        upper = float("inf") if up_to is None else float(up_to)
        if taxable_income > lower:
            tax += (min(taxable_income, upper) - lower) * float(slab.get("rate", 0)) / 100.0
        lower = upper
    if taxable_income <= float(tds_rules.get("rebate_taxable_limit", 0)):
        tax = max(0.0, tax - float(tds_rules.get("rebate_max", 0)))
    tax *= 1 + float(tds_rules.get("cess_pct", 0)) / 100.0
    return _money(tax)


def monthly_tds(gross_monthly, tds_rules):
    taxable = max(0.0, float(gross_monthly) * 12 - float(tds_rules.get("standard_deduction", 0)))
    return _money(annual_income_tax(taxable, tds_rules) / 12.0)


def compute_payroll(gross_monthly, rules=None, lop_days=0, tds_monthly=None):
    """Compute one employee's monthly payslip figures from gross + rules."""
    r = merge_rules(rules)
    gross = float(gross_monthly)
    if gross < 0:
        raise ValueError("gross_monthly cannot be negative")
    standard_days = float(r["standard_days"])
    lop = float(lop_days or 0)
    if standard_days <= 0 or lop < 0 or lop > standard_days:
        raise ValueError("lop_days must be between 0 and standard_days")
    paid_factor = (standard_days - lop) / standard_days

    basic_full = gross * float(r["basic_pct"]) / 100.0
    hra_full = basic_full * float(r["hra_pct_of_basic"]) / 100.0
    special_full = gross - basic_full - hra_full
    basic = _money(basic_full * paid_factor)
    hra = _money(hra_full * paid_factor)
    special = _money(special_full * paid_factor)
    paid_gross = _money(basic + hra + special)

    pf_wage = min(basic, float(r["pf_wage_cap"])) if float(r["pf_wage_cap"]) > 0 else basic
    pf = _money(min(pf_wage * float(r["pf_rate"]) / 100.0, float(r["pf_max"]))
                if float(r["pf_max"]) > 0 else pf_wage * float(r["pf_rate"]) / 100.0)
    esi_applicable = gross <= float(r["esi_wage_limit"])
    esi = _money(paid_gross * float(r["esi_employee_rate"]) / 100.0) if esi_applicable else 0.0
    pt = professional_tax(paid_gross, r["pt_slabs"])
    tds = _money(tds_monthly) if tds_monthly is not None else monthly_tds(gross, r["tds"])
    total_deductions = _money(pf + esi + pt + tds)
    net = _money(paid_gross - total_deductions)

    employer_pf = pf
    employer_esi = _money(paid_gross * float(r["esi_employer_rate"]) / 100.0) if esi_applicable else 0.0
    ctc_monthly = _money(gross + employer_pf + employer_esi)

    return {
        "gross_monthly": _money(gross),
        "standard_days": standard_days,
        "lop_days": lop,
        "paid_days": _money(standard_days - lop),
        "earnings": {"basic": basic, "hra": hra, "special_allowance": special},
        "paid_gross": paid_gross,
        "lop_deduction": _money(gross - paid_gross),
        "deductions": {"pf": pf, "esi": esi, "professional_tax": pt, "tds": tds},
        "total_deductions": total_deductions,
        "net_pay": net,
        "net_in_words": amount_in_words(net),
        "employer": {"pf": employer_pf, "esi": employer_esi},
        "esi_applicable": esi_applicable,
        "ctc_monthly": ctc_monthly,
        "ctc_annual": _money(ctc_monthly * 12),
        "rules_applied": r,
    }


_ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
         "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
         "Seventeen", "Eighteen", "Nineteen"]
_TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"]


def _two_digits(n):
    if n < 20:
        return _ONES[n]
    return (_TENS[n // 10] + (" " + _ONES[n % 10] if n % 10 else "")).strip()


def _indian_words(n):
    """Words for a non-negative int using crore/lakh/thousand grouping."""
    if n == 0:
        return "Zero"
    parts = []
    for value, label in ((10_000_000, "Crore"), (100_000, "Lakh"), (1_000, "Thousand")):
        if n >= value:
            parts.append(f"{_indian_words(n // value) if value == 10_000_000 else _two_digits(n // value)} {label}")
            n %= value
    if n >= 100:
        parts.append(f"{_ONES[n // 100]} Hundred")
        n %= 100
    if n:
        parts.append(_two_digits(n))
    return " ".join(parts)


def amount_in_words(amount):
    """Indian-system words, e.g. 123456.50 -> 'Rupees One Lakh ... and Fifty Paise Only'."""
    amount = _money(amount)
    if amount < 0:
        return "Minus " + amount_in_words(-amount)
    rupees, paise = int(amount), int(round((amount - int(amount)) * 100))
    if paise == 100:
        rupees, paise = rupees + 1, 0
    words = f"Rupees {_indian_words(rupees)}"
    if paise:
        words += f" and {_two_digits(paise)} Paise"
    return words + " Only"


def invoice_totals(items=None, amount=None, gst_rate=18.0, inter_state=False):
    """GST totals for an invoice.

    Either ``items`` ([{description, qty, rate}]) or a single ``amount``
    (taxable value). Intra-state splits GST into CGST+SGST halves;
    inter-state charges IGST at the full rate.
    """
    lines = []
    if items:
        for item in items:
            qty, rate = float(item.get("qty", 1)), float(item.get("rate", item.get("amount", 0)))
            if qty < 0 or rate < 0:
                raise ValueError("invoice qty/rate cannot be negative")
            lines.append({"description": item.get("description", "Services"),
                          "qty": qty, "rate": _money(rate), "amount": _money(qty * rate)})
    elif amount is not None:
        if float(amount) < 0:
            raise ValueError("invoice amount cannot be negative")
        lines.append({"description": "Services", "qty": 1, "rate": _money(amount),
                      "amount": _money(amount)})
    else:
        raise ValueError("invoice requires items or amount")
    subtotal = _money(sum(line["amount"] for line in lines))
    gst_rate = float(gst_rate)
    if gst_rate < 0:
        raise ValueError("gst_rate cannot be negative")
    gst_total = _money(subtotal * gst_rate / 100.0)
    if inter_state:
        cgst = sgst = 0.0
        igst = gst_total
    else:
        cgst = _money(gst_total / 2)
        sgst = _money(gst_total - cgst)  # halves always sum to the GST total
        igst = 0.0
    total = _money(subtotal + gst_total)
    return {"items": lines, "subtotal": subtotal, "gst_rate": gst_rate,
            "cgst": cgst, "sgst": sgst, "igst": igst, "gst_total": gst_total,
            "total": total, "total_in_words": amount_in_words(total),
            "inter_state": bool(inter_state)}
