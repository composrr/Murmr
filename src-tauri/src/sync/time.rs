//! Tiny UTC timestamp helpers for the server's `timestamptz` values, so the
//! sync cursor can step back a little (late commits) without a date crate.

/// Parse "2026-12-11T10:22:33.123456+00:00" / "...Z" / "... 10:22:33+00" to
/// unix milliseconds. Offsets other than UTC are applied.
pub fn parse_ms(s: &str) -> Option<i64> {
    let s = s.trim();
    let (date, rest) = s.split_at(s.find(['T', ' '])?);
    let rest = &rest[1..];
    let mut d = date.split('-');
    let y: i64 = d.next()?.parse().ok()?;
    let m: i64 = d.next()?.parse().ok()?;
    let day: i64 = d.next()?.parse().ok()?;

    // Split time from the zone suffix.
    let zone_at = rest.find(['Z', 'z', '+', '-']).unwrap_or(rest.len());
    let (time, zone) = rest.split_at(zone_at);
    let mut t = time.split(':');
    let hh: i64 = t.next()?.parse().ok()?;
    let mm: i64 = t.next()?.parse().ok()?;
    let sec_part = t.next().unwrap_or("0");
    let (secs, frac) = match sec_part.split_once('.') {
        Some((a, b)) => (a, b),
        None => (sec_part, ""),
    };
    let ss: i64 = secs.parse().ok()?;
    let mut ms: i64 = 0;
    for (i, c) in frac.chars().take(3).enumerate() {
        ms += (c.to_digit(10)? as i64) * 10_i64.pow(2 - i as u32);
    }

    let offset_min: i64 = match zone.chars().next() {
        None | Some('Z') | Some('z') => 0,
        Some(sign) => {
            let body = &zone[1..];
            let (oh, om) = match body.split_once(':') {
                Some((a, b)) => (a.parse::<i64>().ok()?, b.parse::<i64>().ok()?),
                None if body.len() == 4 => (body[..2].parse().ok()?, body[2..].parse().ok()?),
                None => (body.parse().ok()?, 0),
            };
            let v = oh * 60 + om;
            if sign == '-' {
                -v
            } else {
                v
            }
        }
    };

    let days = days_from_civil(y, m, day);
    Some(((days * 86_400 + hh * 3600 + mm * 60 + ss - offset_min * 60) * 1000) + ms)
}

/// Unix ms to "YYYY-MM-DDTHH:MM:SS.mmmZ".
pub fn format_ms(ms: i64) -> String {
    let secs = ms.div_euclid(1000);
    let milli = ms.rem_euclid(1000);
    let days = secs.div_euclid(86_400);
    let sod = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}.{milli:03}Z",
        sod / 3600,
        (sod % 3600) / 60,
        sod % 60
    )
}

// Howard Hinnant's civil-date algorithms.
fn days_from_civil(y: i64, m: i64, d: i64) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_offsets() {
        let ms = parse_ms("2026-12-11T10:22:33.123456+00:00").unwrap();
        assert_eq!(format_ms(ms), "2026-12-11T10:22:33.123Z");
        assert_eq!(parse_ms("2026-12-11T10:22:33.123Z"), Some(ms));
        assert_eq!(parse_ms("2026-12-11 05:22:33.123-05:00"), Some(ms));
        assert_eq!(parse_ms("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse_ms("2000-03-01T00:00:00+00"), Some(951_868_800_000));
        assert_eq!(format_ms(951_868_800_000), "2000-03-01T00:00:00.000Z");
        assert!(parse_ms("nonsense").is_none());
    }
}
