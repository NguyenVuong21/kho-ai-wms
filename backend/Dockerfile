FROM mcr.microsoft.com/dotnet/sdk:8.0
WORKDIR /app
COPY . .
RUN dotnet publish -c Release -o /out
WORKDIR /out
ENV ASPNETCORE_URLS=http://0.0.0.0:5000
CMD ["dotnet","Wms.dll"]
