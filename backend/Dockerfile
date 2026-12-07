FROM maven:3.9.11-eclipse-temurin-21 AS build
WORKDIR /app
COPY backend/pom.xml .
COPY backend/src ./src
RUN mvn -B package

FROM eclipse-temurin:21-jre AS runtime
WORKDIR /app
USER 10001
EXPOSE 8090
ENTRYPOINT ["java", "-jar", "app.jar", "--server.port=8090"]

FROM runtime AS prebuilt
COPY --chmod=0444 backend/target/fulvoryn-0.1.0.jar app.jar

FROM runtime AS bundled
COPY --from=build --chmod=0444 /app/target/fulvoryn-0.1.0.jar app.jar
