#!/usr/bin/env node

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

// Define help information
const helpInfo = `
Usage: swagger-to-vue [options]

Options:
  -h, --help        output usage information
  -i, --input       Path to your Swagger or OpenAPI definition file (.json or .yaml).
  -o, --output      Path to your Vue project where the services will be created.
  -t, --test        Generate unit test files for the services.
  -ts, --typescript Generate TypeScript services.
  -js, --javascript Generate JavaScript services.

Example:
  swagger-to-vue -i ./swagger.yaml -o ./vueProject -ts -t
`;

let inputPath = null;
let outputPath = null;
let generateTest = false;
let generateTs = false;
let generateJs = false;

// Parse command-line arguments
for (let i = 2; i < process.argv.length; i++) {
    switch (process.argv[i]) {
        case '-h':
        case '--help':
            console.log(helpInfo);
            process.exit(0);
            break;
        case '-i':
        case '--input':
            inputPath = process.argv[++i];
            break;
        case '-o':
        case '--output':
            outputPath = process.argv[++i];
            break;
        case '-t':
        case '--test':
            generateTest = true;
            break;
        case '-ts':
        case '--typescript':
            generateTs = true;
            break;
        case '-js':
        case '--javascript':
            generateJs = true;
            break;
        default:
            console.error(`Unknown parameter: ${process.argv[i]}`);
            console.log(helpInfo);
            process.exit(1);
    }
}

if (!inputPath || !outputPath || (!generateTs && !generateJs)) {
    console.error('Input, output paths, and service type (TypeScript or JavaScript) are required');
    console.log(helpInfo);
    process.exit(1);
}

// Check if output directory exists, and create it otherwise
if (!fs.existsSync(outputPath)){
    fs.mkdirSync(outputPath);
}

// Get input parameters
const swaggerFile = inputPath;
const projectFolder = outputPath;

// Start timing
console.time('Total generation time');

// Read Swagger file (JSON or YAML)
let swagger;
const swaggerData = fs.readFileSync(swaggerFile, 'utf-8');
if (path.extname(swaggerFile) === '.json') {
    swagger = JSON.parse(swaggerData);
} else if (path.extname(swaggerFile) === '.yaml') {
    swagger = yaml.load(swaggerData);
} else {
    console.error('Unknown file format. Please provide a .json or .yaml file.');
    process.exit(1);
}

// Get the base URL from the Swagger/OpenAPI file
let globalBaseUrl;
if (swagger.swagger) { // Swagger 2.0
    globalBaseUrl = swagger.host + (swagger.basePath || '');
} else if (swagger.openapi) { // OpenAPI 3.0+
    globalBaseUrl = swagger.servers ? swagger.servers[0].url ? swagger.servers[0].url : '' : '';
} else {
    console.error('Unable to determine Swagger/OpenAPI version. Please make sure your definition file is correctly formatted.');
    process.exit(1);
}

// Counter for the number of generated services
let serviceCount = 0;

// Generate TypeScript or JavaScript services
Object.keys(swagger.paths).forEach(endpoint => {
    // Override the global base URL if 'servers' block is present at the path level
    let pathBaseUrl = globalBaseUrl;
    if (swagger.paths[endpoint].servers && swagger.paths[endpoint].servers.length > 0) {
        pathBaseUrl = swagger.paths[endpoint].servers[0].url;
    }
    Object.keys(swagger.paths[endpoint]).forEach(method => {
        // Ignore 'servers' key in path object
        if (method === 'servers') return;
        
        const operation = swagger.paths[endpoint][method];
        const operationId = operation.operationId;
        
        // Override the path base URL if 'servers' block is present in the operation
        let baseUrl = pathBaseUrl;
        if (operation.servers && operation.servers.length > 0) {
            baseUrl = operation.servers[0].url;
        }

        // Get operation parameters
        let parameters = '';
        if (operation.parameters && operation.parameters.length > 0) {
            parameters = operation.parameters.map(param => `${param.name}: ${param.type}`).join(', ');
        }

        // Generate service
        const serviceFileName = `${operationId}.service`;
        const serviceFileNameWithExtension = `${serviceFileName}.${generateTs ? 'ts' : 'js'}`;
        const serviceTestFileName = `${operationId}.service.test.${generateTs ? 'ts' : 'js'}`;
        const serviceCode = generateTs ?
`import axios from 'axios';

export const ${operationId}Service = {
    ${method}: function(${parameters}): Promise<any> {
        const url = '${baseUrl}' + '${endpoint}';
        return axios.${method}<any>(url, { params: { ${parameters} } });
    }
}` :
`import axios from 'axios';

export const ${operationId}Service = {
    ${method}: function(${parameters}) {
        const url = '${baseUrl}' + '${endpoint}';
        return axios.${method}(url, { params: { ${parameters} } });
    }
}`;
        
        // Generate testing file
        const testCode = `
import { ${operationId}Service } from './${serviceFileName}';
import axios from 'axios';

jest.mock('axios');

describe('${operationId}Service', () => {
    test('service and method exist', () => {
        expect(${operationId}Service).toBeDefined();
        expect(typeof ${operationId}Service.${method}).toBe('function');
    });

    test('${method} method calls axios and returns promise', async () => {
        const data = { result: 'test' };
        axios.${method}.mockResolvedValue({ data });

        const response = await ${operationId}Service.${method}();
        expect(axios.${method}).toHaveBeenCalled();
        expect(response.data).toEqual(data);
    });
});
`;

        // Save the service and test file
        fs.writeFileSync(path.join(projectFolder, serviceFileNameWithExtension), serviceCode);
        if (generateTest) fs.writeFileSync(path.join(projectFolder, serviceTestFileName), testCode);

        // Log the service generation and increment the counter
        generateTest ? console.log(`${serviceFileNameWithExtension} and ${serviceTestFileName} files generated`) : console.log(`${serviceFileNameWithExtension} generated`);
        serviceCount++;
    });
});

// End timing and log the results
console.timeEnd('Total generation time');
console.log(`Total services generated: ${serviceCount}`);

