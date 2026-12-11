const normalizeStudentName = value => String(value || '').trim().replace(/\s+/g, ' ');
const isValidStudentNamePart = value => {
  const name = normalizeStudentName(value);
  return name.length <= 80 && (name.match(/\p{L}/gu) || []).length >= 2 && /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u.test(name);
};
const isValidStudentFullName = value => {
  const parts = normalizeStudentName(value).split(' ');
  const lastName = parts.slice(1).join(' ');
  return isValidStudentNamePart(parts[0]) && lastName.length > 0 && lastName.length <= 80;
};
