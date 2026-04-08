# Populemetry Waitlist Server

## Overview
This application is a high-performance web server designed to manage user registrations, waitlist tracking, referral programs, and email notifications using a scalable and resilient architecture. The system utilizes **PostgreSQL** for data persistence and **Redis** for queuing.

## Installation & Setup
### **1. Clone the repository**
```sh
$ git clone https://github.com/populemetry/populemetry-web-server.git
$ cd populemetry-web-server
```

### **2. Set up environment variables**
Copy the `.env.example` file and update the necessary values:
```sh
$ cp .env.example .env
```
Modify the `.env` file with the **PostgreSQL**, **Redis**, and **SendGrid** credentials.

### **3. Install dependencies**
```sh
$ npm install
```

### **4. Run the application locally**
#### Start the server in development mode
```sh
$ npm run start:dev
```
#### Start the workers (email & referral updates)
```sh
$ npm run workers:dev
```

## Running with Docker
### **1. Build and start containers**
```sh
$ docker-compose up --build -d
```
### **2. Check running containers**
```sh
$ docker ps
```
### **3. Stop and remove containers**
```sh
$ docker-compose down
```

## Testing
### **Run unit tests**
```sh
$ npm run test:unit
```
### **Run integration tests**
```sh
$ npm run test:integration
```
### **Run all tests**
```sh
$ npm test
```

## Contributing
1. **Fork the repository**
2. **Create a new branch**
```sh
$ git checkout -b feature-name
```
3. **Commit your changes**
```sh
$ git commit -m "Add new feature"
```
4. **Push to your branch**
```sh
$ git push origin feature-name
```
5. **Create a pull request**

## Contact
For questions or support, reach out via **GitHub Issues**.
