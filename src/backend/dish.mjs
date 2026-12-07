export function parsePrice(value) {
  const text = String(value).trim();
  if (!text) return null;
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(text))
    throw new Error("Укажите цену в рублях, например 250 или 250,50.");
  const [whole, fraction = ""] = text.replace(",", ".").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatPrice(kopecks) {
  return kopecks === null || kopecks === undefined
    ? ""
    : new Intl.NumberFormat("ru-RU", {
        style: "currency",
        currency: "RUB",
        maximumFractionDigits: kopecks % 100 ? 2 : 0,
      }).format(kopecks / 100);
}

export function validateDish(values) {
  const name = values.name.trim();
  const description = values.description.trim();
  const sortOrder = Number(values.sort_order);
  if (!name || name.length > 160)
    throw new Error("Название должно содержать от 1 до 160 символов.");
  if (description.length > 2000)
    throw new Error("Описание не должно превышать 2000 символов.");
  if (!values.category_id) throw new Error("Выберите категорию.");
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100000)
    throw new Error("Порядок должен быть целым числом от 0 до 100000.");
  return {
    name,
    description,
    category_id: values.category_id,
    price_kopecks: parsePrice(values.price),
    sort_order: sortOrder,
    is_visible: Boolean(values.is_visible),
  };
}
