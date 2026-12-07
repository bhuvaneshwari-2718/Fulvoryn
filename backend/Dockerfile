FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --chmod=0444 backend/target/fulvoryn-0.1.0.jar app.jar
USER 10001
EXPOSE 8090
ENTRYPOINT ["java", "-jar", "app.jar", "--server.port=8090"]
