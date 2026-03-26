# zapretka-single-exe

## Overview
This project is a simple messaging application that allows users to communicate in real-time. It is built using Node.js and can be packaged into a single executable file for easy distribution.

## Getting Started

### Prerequisites
- Node.js installed on your machine.
- npm (Node Package Manager) comes with Node.js.

### Installation
1. Clone the repository:
   ```
   git clone <repository-url>
   cd zapretka-single-exe
   ```

2. Install the dependencies:
   ```
   npm install
   ```

### Running the Application
To run the application in development mode, use the following command:
```
npm start
```

### Creating an Executable
To create a standalone executable file, you can use tools like `pkg` or `nexe`. Follow these steps:

1. Install `pkg` globally:
   ```
   npm install -g pkg
   ```

2. Build the executable:
   ```
   pkg package.json
   ```

This will generate an executable file in the current directory that you can run on different systems without needing Node.js installed.

## Usage
After running the executable, you can log in with the provided test users and start messaging.

## Contributing
Feel free to submit issues or pull requests if you have suggestions or improvements.

## License
This project is licensed under the MIT License.