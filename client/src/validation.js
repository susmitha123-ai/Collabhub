export function emailIsValid(value) {
  if(typeof value!=='string'||value.length>254||value!==value.trim())return false;
  const at=value.lastIndexOf('@');if(at<1||at!==value.indexOf('@'))return false;
  const local=value.slice(0,at),domain=value.slice(at+1);
  if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||domain.length>253)return false;
  if(!/^[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local))return false;
  const labels=domain.split('.');
  return labels.length>=2&&labels.every(x=>x.length>0&&x.length<=63&&/^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(x))&&labels.at(-1).length>=2;
}
export function passwordStrength(password) {
  if(!password)return null;
  if(/\s/.test(password))return 'Weak';
  const checks=[password.length>=8,/[A-Z]/.test(password),/[a-z]/.test(password),/\d/.test(password),/[^A-Za-z\d\s]/.test(password)];
  const score=checks.filter(Boolean).length;
  if(password.length>=12&&checks.slice(1).every(Boolean))return 'Strong';
  if(password.length>=8&&checks.slice(1).filter(Boolean).length>=3)return 'Medium';
  return 'Weak';
}
export function passwordIsValid(password) {
  return typeof password==='string'&&password.length>=8&&password.length<=128&&!/\s/.test(password)&&/[a-z]/.test(password)&&/[A-Z]/.test(password)&&/\d/.test(password)&&/[^A-Za-z\d\s]/.test(password);
}
