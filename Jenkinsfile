pipeline {
    agent any

    environment {
        IMAGE_NAME = "madhu58/secure-mobile-os-ui:latest"
        CONTAINER_NAME = "secure-container"
        HOST_PORT = "5000"
    }

    stages {
        stage('Check Docker') {
            steps {
                bat 'docker version'
            }
        }

        stage('Validate Files') {
            steps {
                bat '''
                    if not exist index.html exit /b 1
                    if not exist style.css exit /b 1
                    if not exist script.js exit /b 1
                    if not exist nginx.conf exit /b 1
                    if not exist Dockerfile exit /b 1
                '''
            }
        }

        stage('Build Docker Image') {
            steps {
                bat "docker build -t %IMAGE_NAME% ."
            }
        }

        stage('Docker Login') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'dockerhub-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'echo %PASS%| docker login -u %USER% --password-stdin'
                }
            }
        }

        stage('Push Image') {
            steps {
                bat "docker push %IMAGE_NAME%"
            }
        }

        stage('Run Container') {
            steps {
                bat "docker rm -f %CONTAINER_NAME% || echo no container"
                bat "docker run -d -p %HOST_PORT%:80 --restart unless-stopped --name %CONTAINER_NAME% %IMAGE_NAME%"
            }
        }

        stage('Verify Health') {
            steps {
                bat "curl -sf http://localhost:%HOST_PORT%/health"
            }
        }
    }

    post {
        always {
            bat 'docker logout || echo already logged out'
            echo 'Pipeline finished'
        }
        success {
            echo 'Pipeline success'
        }
        failure {
            echo 'Pipeline failed'
        }
    }
}