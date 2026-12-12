export function holidayTokenSecret(): string {
    const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
    if (!secret) throw new Error('Holiday QR codes require AUTH_SECRET or NEXTAUTH_SECRET');
    return secret;
}
