pipeline {
    agent any

    environment {
        IMAGE_NAME = "madhu58/secure-mobile-os-ui"
        APP_VERSION = "v2.0"
    }

    stages {
        stage('Check Docker') {
            steps {
                bat 'docker version'
            }
        }

        stage('Build Docker Image') {
            steps {
                bat "docker build -t %IMAGE_NAME%:%APP_VERSION% -t %IMAGE_NAME%:latest ."
            }
        }

        stage('Docker Login') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'docker-creds', usernameVariable: 'USER', passwordVariable: 'PASS')]) {
                    bat 'docker login -u %USER% -p %PASS%'
                }
            }
        }

        stage('Push Image') {
            steps {
                bat "docker push %IMAGE_NAME%:%APP_VERSION%"
                bat "docker push %IMAGE_NAME%:latest"
            }
        }

        stage('Run Container') {
            steps {
                bat 'docker rm -f secure-container || echo no container'
                bat "docker run -d -p 5000:80 --name secure-container %IMAGE_NAME%:%APP_VERSION%"
            }
        }
    }

    post {
        always {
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