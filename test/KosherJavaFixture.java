import com.kosherjava.zmanim.AstronomicalCalendar;
import com.kosherjava.zmanim.util.GeoLocation;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.Random;

/**
 * Writes expected values from KosherJava as JSON. To regenerate kosherjava.json, with KosherJava compiled to CLASSES:
 *
 *   java -cp CLASSES test/KosherJavaFixture.java > test/kosherjava.json
 *
 * Given a number, writes that many random cases instead.
 */
public class KosherJavaFixture extends AstronomicalCalendar {
	KosherJavaFixture(GeoLocation location) { super(location); }

	static final Object[][] LOCATIONS = {
		{"Denver", 39.73915, -104.9847, 1636.0, 0.0, 0.0, "America/Denver"},
		{"Lakewood", 40.0721087, -74.2400243, 15.0, 0.0, 0.0, "America/New_York"},
		{"Jerusalem", 31.7962994, 35.1053185, 754.0, 200.0, 900.0, "Asia/Jerusalem"},
		{"London", 51.5074, -0.1278, 0.0, 0.0, 0.0, "Europe/London"},
		{"Kathmandu", 27.7172, 85.324, 1400.0, 0.0, 0.0, "Asia/Kathmandu"},
		{"Sydney", -33.8688, 151.2093, 58.0, 0.0, 0.0, "Australia/Sydney"},
		{"Macapa", 0.0349, -51.0694, 15.0, 0.0, 0.0, "America/Belem"},
		{"Ushuaia", -54.8019, -68.303, 23.0, 0.0, 0.0, "America/Argentina/Ushuaia"},
		{"Tromso", 69.6492, 18.9553, 0.0, 0.0, 0.0, "Europe/Oslo"},
		{"Longyearbyen", 78.2232, 15.6267, 0.0, 0.0, 0.0, "Arctic/Longyearbyen"},
		{"Anadyr", 64.7337, 177.4968, 0.0, 0.0, 0.0, "Asia/Anadyr"},
		{"Cape Schmidt", 68.88, -179.37, 0.0, 0.0, 0.0, "Asia/Anadyr"},
		{"Apia", -13.8333, -171.7667, 0.0, 0.0, 0.0, "Pacific/Apia"},
		{"Kiritimati", 1.87, -157.43, 0.0, 0.0, 0.0, "Pacific/Kiritimati"},
		{"Suva", -18.1416, 178.4419, 6.0, 0.0, 0.0, "Pacific/Fiji"},
		{"Honolulu", 21.30694, -157.85833, 0.0, 0.0, 0.0, "Pacific/Honolulu"},
		{"Havana", 23.1136, -82.3666, 59.0, 0.0, 0.0, "America/Havana"},
	};
	static final String[] DATES = {
		"1883-11-18", "1955-02-26", "1977-04-01", "1990-06-15", "1999-12-31", "2000-01-01", "2000-02-29", "2000-03-01",
		"2011-12-29", "2011-12-30", "2011-12-31", "2020-02-29", "2020-06-05", "2021-01-10", "2024-12-31", "2026-03-08",
		"2026-06-21", "2026-11-01", "2026-12-21", "2100-02-28", "2100-03-01"
	};

	static String ms(Instant instant) { return instant == null ? "null" : Long.toString(instant.toEpochMilli()); }

	String row(LocalDate date) {
		setLocalDate(date);
		GeoLocation g = getGeoLocation();
		Instant probe = Instant.ofEpochSecond(date.toEpochDay() * 86400 + 37000);
		return String.join(",",
			"\"" + date + "\"", ms(getMidnightLastNight().toInstant()), ms(getMidnightTonight().toInstant()),
			ms(getSunrise()), ms(getSeaLevelSunrise()), ms(getSunset()), ms(getSeaLevelSunset()),
			ms(getSunriseOffsetByDegrees(106.1)), ms(getSunsetOffsetByDegrees(98.5)),
			ms(getSunTransit()), ms(getSolarMidnight()),
			ms(getTimeAtAzimuth90Or270(90)), ms(getTimeAtAzimuth90Or270(270)), ms(getLocalMeanTime(LocalTime.NOON)),
			Long.toString(g.getLocalMeanTimeOffset(probe)), Integer.toString(g.getAntimeridianAdjustment(probe)),
			Double.toString(getAstronomicalCalculator().getSolarElevation(probe, g)),
			Double.toString(getAstronomicalCalculator().getSolarAzimuth(probe, g)));
	}

	static void print(Object[] l, String rows, boolean last) {
		System.out.println("{\"location\":[\"" + l[0] + "\"," + l[1] + "," + l[2] + "," + l[3] + "," + l[4] + "," + l[5]
			+ ",\"" + l[6] + "\"],\"days\":[\n" + rows + "\n]}" + (last ? "" : ","));
	}

	static KosherJavaFixture at(Object[] l) {
		return new KosherJavaFixture(new GeoLocation((String) l[0], (double) l[1], (double) l[2], (double) l[3], (double) l[4],
			(double) l[5], ZoneId.of((String) l[6])));
	}

	public static void main(String[] args) {
		System.out.println("[");
		if (args.length > 0) {
			int count = Integer.parseInt(args[0]);
			Random random = new Random(613);
			String[] zones = ZoneId.getAvailableZoneIds().stream().filter(z -> z.matches(
				"(Africa|America|Antarctica|Asia|Atlantic|Australia|Europe|Indian|Pacific)/.*")).sorted().toArray(String[]::new);
			for (int i = 0; i < count; i++) {
				String zone = zones[random.nextInt(zones.length)];
				// near the zone's own longitude, since other combinations are not real places
				double hours = ZoneId.of(zone).getRules().getStandardOffset(Instant.EPOCH.plusSeconds(1700000000L)).getTotalSeconds() / 3600.0;
				double longitude = (hours * 15 + random.nextDouble() * 50 - 25 + 540) % 360 - 180;
				Object[] l = {"r" + i, random.nextDouble() * 178 - 89, longitude,
					random.nextDouble() * 3000, random.nextDouble() * 1000, random.nextDouble() * 1000, zone};
				LocalDate date = LocalDate.of(1752, 10, 1).plusDays(random.nextInt(365 * 450));
				print(l, "[" + at(l).row(date) + "]", i == count - 1);
			}
		} else {
			for (int i = 0; i < LOCATIONS.length; i++) {
				StringBuilder rows = new StringBuilder();
				for (String date : DATES) {
					rows.append(rows.length() == 0 ? "[" : ",\n[").append(at(LOCATIONS[i]).row(LocalDate.parse(date))).append("]");
				}
				print(LOCATIONS[i], rows.toString(), i == LOCATIONS.length - 1);
			}
		}
		System.out.println("]");
	}
}
