import gps

session = gps.gps(mode=gps.WATCH_ENABLE | gps.WATCH_NEWSTYLE)

while True:
        report = session.next()

        if report["class"] == "TPV":
                if hasattr(report, "lat") and hasattr(report, "lon"):
                        print(f"Latitude: {report.lat}")
                        print(f"Longitude: {report.lon}")

                if hasattr(report, "speed"):
                        print(f"Speed:          {report.speed * 3.6:.2f} km/h")

                if hasattr(report, "alt"):
                        print(f"Altitude: {report.alt:.2f} m")


                if hasattr(report, "time"):
                        print(str(report.time))
                print("-" * 30)